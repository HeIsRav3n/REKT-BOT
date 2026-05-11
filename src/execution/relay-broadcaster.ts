import { ethers } from "ethers";
import { FlashbotsBundleProvider } from "@flashbots/ethers-provider-bundle";
import axios from "axios";
import { config } from "../core/config";
import { logger } from "../core/logger";
import { MintIntent, toTransactionRequest } from "../types/mint";

export interface RelayClient {
  name: string;
  send(rawSignedTx: string, targetBlock: number): Promise<void>;
}

interface RelayStats {
  success: number;
  failure: number;
  consecutiveFailures: number;
  latencyMs: number;
  cooldownUntil: number;
}

export class RelayBroadcaster {
  private readonly relayStats = new Map<string, RelayStats>();

  constructor(private readonly relays: RelayClient[]) {}

  private getStats(relayName: string): RelayStats {
    const existing = this.relayStats.get(relayName);
    if (existing) {
      return existing;
    }
    const initial: RelayStats = {
      success: 0,
      failure: 0,
      consecutiveFailures: 0,
      latencyMs: 500,
      cooldownUntil: 0,
    };
    this.relayStats.set(relayName, initial);
    return initial;
  }

  private isInCooldown(relayName: string, now = Date.now()): boolean {
    const stats = this.getStats(relayName);
    return stats.cooldownUntil > now;
  }

  private scoreRelay(relay: RelayClient): number {
    const stats = this.getStats(relay.name);
    if (this.isInCooldown(relay.name)) {
      return Number.NEGATIVE_INFINITY;
    }
    const reliability = (stats.success + 1) / (stats.failure + 1);
    const latencyFactor = 1 / (1 + stats.latencyMs / 1000);
    return reliability * latencyFactor;
  }

  private orderedRelays(): RelayClient[] {
    const now = Date.now();
    const activeRelays = this.relays.filter((relay) => !this.isInCooldown(relay.name, now));
    const source = activeRelays.length > 0 ? activeRelays : this.relays;
    return [...source].sort((a, b) => this.scoreRelay(b) - this.scoreRelay(a));
  }

  private markRelayResult(relayName: string, ok: boolean, durationMs: number): void {
    const current = this.getStats(relayName);
    current.latencyMs =
      current.latencyMs * (1 - config.RELAY_LATENCY_ALPHA) + durationMs * config.RELAY_LATENCY_ALPHA;

    if (ok) {
      current.success += 1;
      current.consecutiveFailures = 0;
      current.cooldownUntil = 0;
    } else {
      current.failure += 1;
      current.consecutiveFailures += 1;
      if (current.consecutiveFailures >= config.RELAY_CONSECUTIVE_FAILURE_THRESHOLD) {
        current.cooldownUntil = Date.now() + config.RELAY_FAILURE_COOLDOWN_MS;
        logger.warn(
          {
            relay: relayName,
            consecutiveFailures: current.consecutiveFailures,
            cooldownUntil: current.cooldownUntil,
          },
          "Relay moved to cooldown",
        );
      }
    }

    this.relayStats.set(relayName, current);
  }

  async broadcastWindow(
    wallet: ethers.Wallet,
    intent: MintIntent,
    currentBlock: number,
    blocksAhead = 5,
  ): Promise<void> {
    const signed = await wallet.signTransaction(toTransactionRequest(intent));
    const jobs: Promise<void>[] = [];
    const relaysInOrder = this.orderedRelays();

    for (let i = 1; i <= blocksAhead; i += 1) {
      const targetBlock = currentBlock + i;
      for (const relay of relaysInOrder) {
        jobs.push(
          (async () => {
            const startedAt = Date.now();
            try {
              await relay.send(signed, targetBlock);
              this.markRelayResult(relay.name, true, Date.now() - startedAt);
            } catch (error) {
              this.markRelayResult(relay.name, false, Date.now() - startedAt);
              logger.warn(
                { relay: relay.name, targetBlock, error: String(error) },
                "Relay submission failed",
              );
            }
          })(),
        );
      }
    }

    await Promise.all(jobs);
  }
}

export class PublicMempoolRelay implements RelayClient {
  name = "public-mempool";

  constructor(private readonly provider: ethers.Provider) {}

  async send(rawSignedTx: string): Promise<void> {
    await this.provider.broadcastTransaction(rawSignedTx);
  }
}

export class FlashbotsRelay implements RelayClient {
  name = "flashbots";

  constructor(
    private readonly provider: ethers.Provider,
    private readonly authSigner: ethers.Wallet,
    private readonly relayUrl?: string,
  ) {}

  private flashbotsProviderPromise: Promise<FlashbotsBundleProvider> | null = null;

  private async getFlashbotsProvider(): Promise<FlashbotsBundleProvider> {
    if (!this.flashbotsProviderPromise) {
      const relayEndpoint = this.relayUrl ?? "https://relay.flashbots.net";
      this.flashbotsProviderPromise = FlashbotsBundleProvider.create(
        this.provider as any,
        this.authSigner as any,
        relayEndpoint,
      );
    }
    return this.flashbotsProviderPromise;
  }

  async send(rawSignedTx: string, targetBlock: number): Promise<void> {
    const fb = await this.getFlashbotsProvider();
    const response = await fb.sendRawBundle([rawSignedTx], targetBlock);
    if ("error" in response) {
      throw new Error(response.error.message);
    }
    logger.debug({ targetBlock, bundleHash: response.bundleHash }, "Flashbots bundle sent");
  }
}

export class BloxrouteRelay implements RelayClient {
  name = "bloxroute";

  constructor(
    private readonly relayUrl: string,
    private readonly authHeader: string,
    private readonly method: string,
  ) {}

  async send(rawSignedTx: string, targetBlock: number): Promise<void> {
    const payload = {
      id: 1,
      jsonrpc: "2.0",
      method: this.method,
      params: {
        transaction: [rawSignedTx],
        block_number: `0x${targetBlock.toString(16)}`,
      },
    };

    const response = await axios.post(this.relayUrl, payload, {
      headers: {
        Authorization: this.authHeader,
        "Content-Type": "application/json",
      },
      timeout: 5000,
    });

    if (response.data?.error) {
      throw new Error(String(response.data.error?.message ?? "Unknown bloXroute error"));
    }
    logger.debug({ targetBlock }, "bloXroute bundle sent");
  }
}
