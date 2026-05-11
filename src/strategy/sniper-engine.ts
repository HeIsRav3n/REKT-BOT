import { ethers } from "ethers";
import { config } from "../core/config";
import { IdempotencyStore } from "../core/idempotency";
import { logger } from "../core/logger";
import { getAggressiveGas } from "../execution/gas-engine";
import { CalldataProvider } from "../providers/calldata-provider";
import { RelayBroadcaster } from "../execution/relay-broadcaster";
import { simulateMint } from "../execution/simulation";
import { WalletShardManager } from "../execution/wallet-shard-manager";
import { MintIntent } from "../types/mint";
import { MintCallDescriptor, parseMintCall } from "./mint-selector";

export class SniperEngine {
  private pendingHandler: ((txHash: string) => Promise<void>) | null = null;
  private targetContract = config.TARGET_CONTRACT;
  private maxMintQuantity = config.MAX_MINT_QUANTITY;
  private maxMintPriceEth = config.MAX_MINT_PRICE_ETH;
  private merkleProof = [...config.merkleProof];
  private merkleMaxAllowance = config.MERKLE_MAX_ALLOWANCE;

  constructor(
    private readonly provider: ethers.Provider,
    private readonly shardManager: WalletShardManager,
    private readonly calldataProvider: CalldataProvider,
    private readonly broadcaster: RelayBroadcaster,
    private readonly idempotency: IdempotencyStore,
  ) {}

  arm(targetContract: string): void {
    if (this.pendingHandler) {
      this.disarm();
    }

    const normalizedTarget = targetContract.toLowerCase();
    this.targetContract = targetContract;
    logger.info({ targetContract: normalizedTarget }, "Sniper armed");

    this.pendingHandler = async (txHash: string) => {
      try {
        const tx = await this.provider.getTransaction(txHash);
        if (!tx?.to || tx.to.toLowerCase() !== normalizedTarget || !tx.data) {
          return;
        }

        const mintCall = parseMintCall(tx.data);
        if (!mintCall) {
          return;
        }

        const claimKey = `mint:pending:${txHash}`;
        const claimed = await this.idempotency.claim(claimKey, config.IDEMPOTENCY_TTL_SEC);
        if (!claimed) {
          return;
        }

        logger.info({ txHash, method: mintCall.name, signature: mintCall.signature }, "Mint intent detected in mempool");
        await this.trySnipe(mintCall);
      } catch (error) {
        logger.warn({ error: String(error) }, "Pending handler failed");
      }
    };

    logger.info({ providerType: this.provider.constructor.name }, "Arming sniper engine");
    if ("providerConfigs" in this.provider && Array.isArray((this.provider as any).providerConfigs)) {
      const fallback = this.provider as any;
      logger.info({ subProviderCount: fallback.providerConfigs.length }, "Subscribing to fallback sub-providers");
      for (const pConfig of fallback.providerConfigs) {
        try {
          pConfig.provider.on("pending", this.pendingHandler);
          logger.info({ subProvider: pConfig.provider.constructor.name }, "Subscribed to sub-provider pending event");
        } catch (e) {
          logger.debug({ provider: pConfig.provider.constructor.name, error: String(e) }, "Sub-provider does not support pending event");
        }
      }
    } else {
      logger.info("Subscribing to main provider pending event");
      this.provider.on("pending", this.pendingHandler);
    }
  }

  disarm(): void {
    if (!this.pendingHandler) {
      return;
    }
    if ("providerConfigs" in this.provider && Array.isArray((this.provider as any).providerConfigs)) {
      const fallback = this.provider as any;
      for (const pConfig of fallback.providerConfigs) {
        try {
          pConfig.provider.off("pending", this.pendingHandler);
        } catch (e) {
          // ignore
        }
      }
    } else {
      this.provider.off("pending", this.pendingHandler);
    }
    this.pendingHandler = null;
    logger.info("Sniper disarmed");
  }

  isArmed(): boolean {
    return this.pendingHandler !== null;
  }

  getSettings(): {
    targetContract: string;
    maxMintQuantity: number;
    maxMintPriceEth: number;
    merkleProofCount: number;
    merkleMaxAllowance: number;
  } {
    return {
      targetContract: this.targetContract,
      maxMintQuantity: this.maxMintQuantity,
      maxMintPriceEth: this.maxMintPriceEth,
      merkleProofCount: this.merkleProof.length,
      merkleMaxAllowance: this.merkleMaxAllowance,
    };
  }

  setTargetContract(targetContract: string): void {
    this.targetContract = targetContract;
  }

  setMintQuantity(quantity: number): void {
    this.maxMintQuantity = quantity;
  }

  setMaxMintPriceEth(maxMintPriceEth: number): void {
    this.maxMintPriceEth = maxMintPriceEth;
  }

  setMerkleProof(proof: string[]): void {
    this.merkleProof = [...proof];
  }

  clearMerkleProof(): void {
    this.merkleProof = [];
  }

  setMerkleMaxAllowance(allowance: number): void {
    this.merkleMaxAllowance = allowance;
  }

  async executeMintCall(
    mintCall: MintCallDescriptor,
    overrides?: {
      targetContract?: string;
      quantity?: number;
      maxMintPriceEth?: number;
      merkleProof?: string[];
      merkleMaxAllowance?: number;
    },
  ): Promise<void> {
    await this.trySnipe(mintCall, overrides);
  }

  private async trySnipe(
    mintCall: MintCallDescriptor,
    overrides?: {
      targetContract?: string;
      quantity?: number;
      maxMintPriceEth?: number;
      merkleProof?: string[];
      merkleMaxAllowance?: number;
    },
  ): Promise<void> {
    const quantity = overrides?.quantity ?? this.maxMintQuantity;
    const targetContract = overrides?.targetContract ?? this.targetContract;
    const maxMintPriceEth = overrides?.maxMintPriceEth ?? this.maxMintPriceEth;
    const merkleProof = overrides?.merkleProof ?? this.merkleProof;
    const merkleMaxAllowance = overrides?.merkleMaxAllowance ?? this.merkleMaxAllowance;
    const shard = this.shardManager.nextShard();
    let prepared;
    try {
      prepared = await this.calldataProvider.prepare({
        walletAddress: shard.wallet.address,
        targetContract,
        quantity,
        maxMintPriceEth,
        merkleProof,
        merkleMaxAllowance,
        mintCall,
      });
    } catch (error) {
      logger.warn(
        { error: String(error), method: mintCall.name, signature: mintCall.signature },
        "Unable to encode mint calldata",
      );
      return;
    }
    if (!prepared) {
      logger.warn({ provider: this.calldataProvider.name }, "Calldata provider returned no payload");
      return;
    }

    const gas = await getAggressiveGas(this.provider);
    const nonce = await shard.nonceManager.reserveNonce();
    const retryKey = `mint:retry:${targetContract.toLowerCase()}:${nonce}`;
    let anySent = false;

    for (let attempt = 1; attempt <= config.REPLACEMENT_ATTEMPTS; attempt += 1) {
      const multiplier = BigInt(100 + (attempt - 1) * config.REPLACEMENT_BUMP_PERCENT);
      const intent: MintIntent = {
        to: prepared.to,
        data: prepared.data,
        value: prepared.value,
        gasLimit: BigInt(config.DEFAULT_GAS_LIMIT),
        nonce,
        chainId: config.CHAIN_ID,
        maxFeePerGas: (gas.maxFeePerGas * multiplier) / 100n,
        maxPriorityFeePerGas: (gas.maxPriorityFeePerGas * multiplier) / 100n,
      };

      const sim = await simulateMint(this.provider, shard.wallet.address, intent);
      if (!sim.ok) {
        logger.warn({ reason: sim.error, attempt, shard: shard.label }, "Simulation failed. Skipping this attempt");
        continue;
      }

      const currentBlock = await this.provider.getBlockNumber();
      await this.broadcaster.broadcastWindow(
        shard.wallet,
        intent,
        currentBlock,
        config.BUNDLE_BLOCKS_AHEAD,
      );
      anySent = true;

      const retryCount = await this.idempotency.incrementRetry(retryKey, config.IDEMPOTENCY_TTL_SEC);
      logger.info(
        {
          methodName: mintCall.name,
          signature: mintCall.signature,
          nonce,
          attempt,
          retryCount,
          shard: shard.label,
          signer: shard.wallet.address,
          maxFeePerGas: intent.maxFeePerGas.toString(),
        },
        "Mint broadcasted",
      );

      if (attempt < config.REPLACEMENT_ATTEMPTS) {
        await this.sleep(config.REPLACEMENT_INTERVAL_MS);
      }
    }

    if (!anySent) {
      await shard.nonceManager.syncNonce();
    }
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}
