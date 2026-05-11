import { ethers } from "ethers";
import { logger } from "../core/logger";
import { SniperRuntime } from "../runtime/sniper-runtime";
import { extractMintQuantity, parseMintCall } from "../strategy/mint-selector";

export class CopyMintService {
  private readonly wallets = new Set<string>();
  private pendingHandler: ((txHash: string) => Promise<void>) | null = null;

  constructor(
    private readonly provider: ethers.Provider,
    private readonly runtime: SniperRuntime,
  ) {}

  start(): void {
    if (this.pendingHandler) {
      return;
    }

    this.pendingHandler = async (txHash: string) => {
      if (this.wallets.size === 0) {
        return;
      }
      try {
        const tx = await this.provider.getTransaction(txHash);
        if (!tx?.from || !tx.to || !tx.data) {
          return;
        }
        if (!this.wallets.has(tx.from.toLowerCase())) {
          return;
        }
        if ((tx.value ?? 0n) !== 0n) {
          return;
        }

        const mintCall = parseMintCall(tx.data);
        if (!mintCall) {
          return;
        }

        const quantity = extractMintQuantity(tx.data) ?? this.runtime.status().maxMintQuantity;
        await this.runtime.executeMintCall(mintCall, {
          targetContract: tx.to,
          quantity,
          maxMintPriceEth: 0,
        });
        logger.info({ wallet: tx.from, contract: tx.to, quantity }, "Copy mint executed");
      } catch (error) {
        logger.warn({ error: String(error) }, "Copy mint handler failed");
      }
    };

    if ("providerConfigs" in this.provider && Array.isArray((this.provider as any).providerConfigs)) {
      const fallback = this.provider as any;
      for (const pConfig of fallback.providerConfigs) {
        try {
          pConfig.provider.on("pending", this.pendingHandler);
        } catch (e) {
          // ignore
        }
      }
    } else {
      this.provider.on("pending", this.pendingHandler);
    }
  }

  stop(): void {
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
  }

  addWallet(address: string): void {
    this.wallets.add(address.toLowerCase());
  }

  removeWallet(address: string): boolean {
    return this.wallets.delete(address.toLowerCase());
  }

  listWallets(): string[] {
    return [...this.wallets.values()].sort();
  }
}
