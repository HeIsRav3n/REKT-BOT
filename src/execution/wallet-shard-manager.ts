import { ethers } from "ethers";
import { logger } from "../core/logger";
import { NonceManager } from "./nonce-manager";

export interface WalletShard {
  wallet: ethers.Wallet;
  nonceManager: NonceManager;
  label: string;
}

export class WalletShardManager {
  private readonly shards: WalletShard[];
  private readonly shardHealth = new Map<string, boolean>();
  private cursor = 0;
  private healthMonitorTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly provider: ethers.Provider,
    privateKeys: string[],
    private readonly minBalanceWei: bigint,
  ) {
    this.shards = privateKeys.map((privateKey, index) => {
      const wallet = new ethers.Wallet(privateKey, provider);
      this.shardHealth.set(wallet.address.toLowerCase(), true);
      return {
        wallet,
        nonceManager: new NonceManager(provider, wallet.address),
        label: `shard-${index + 1}`,
      };
    });
  }

  get size(): number {
    return this.shards.length;
  }

  get healthyCount(): number {
    return this.shards.filter((shard) => this.isHealthy(shard)).length;
  }

  firstShard(): WalletShard {
    if (this.shards.length === 0) {
      throw new Error("No wallet shards available");
    }
    return this.shards[0];
  }

  async refreshHealth(): Promise<void> {
    for (const shard of this.shards) {
      const balance = await this.provider.getBalance(shard.wallet.address, "latest");
      const healthy = balance >= this.minBalanceWei;
      this.shardHealth.set(shard.wallet.address.toLowerCase(), healthy);
      if (!healthy) {
        logger.warn(
          {
            shard: shard.label,
            address: shard.wallet.address,
            balanceWei: balance.toString(),
            requiredWei: this.minBalanceWei.toString(),
          },
          "Shard marked unhealthy due to low balance",
        );
      }
    }
  }

  startHealthMonitor(intervalMs: number): void {
    if (this.healthMonitorTimer) {
      clearInterval(this.healthMonitorTimer);
      this.healthMonitorTimer = null;
    }
    this.healthMonitorTimer = setInterval(() => {
      this.refreshHealth().catch((error) => {
        logger.warn({ error: String(error) }, "Shard health refresh failed");
      });
    }, intervalMs);
  }

  nextShard(): WalletShard {
    if (this.shards.length === 0) {
      throw new Error("No wallet shards available");
    }

    const healthyShards = this.shards.filter((shard) => this.isHealthy(shard));
    if (healthyShards.length === 0) {
      throw new Error("No healthy wallet shards available");
    }

    const shard = healthyShards[this.cursor % healthyShards.length];
    this.cursor = (this.cursor + 1) % healthyShards.length;
    return shard;
  }

  private isHealthy(shard: WalletShard): boolean {
    return this.shardHealth.get(shard.wallet.address.toLowerCase()) ?? true;
  }
}
