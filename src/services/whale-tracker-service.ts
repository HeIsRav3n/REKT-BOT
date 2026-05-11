import axios from "axios";
import { logger } from "../core/logger";

export interface WhaleActivity {
  type: "sale" | "listing" | "transfer" | "mint";
  from: string;
  to?: string;
  collection: string;
  tokenId: string;
  price?: number;
  timestamp: number;
}

/**
 * Whale Tracker Service
 * Tracks specific wallets for high-value activities and instant alerts.
 */
export class WhaleTrackerService {
  private readonly baseUrl = "https://api.opensea.io/api/v2";
  private readonly apiKey?: string;
  private trackedWallets: Set<string> = new Set();
  private timers: Map<string, NodeJS.Timeout> = new Map();

  constructor(apiKey?: string) {
    this.apiKey = apiKey;
  }

  /**
   * Start tracking a whale wallet.
   */
  startTracking(wallet: string, onActivity: (activity: WhaleActivity) => void, intervalMs = 30000): void {
    if (this.trackedWallets.has(wallet)) return;
    
    this.trackedWallets.add(wallet);
    logger.info({ wallet }, "Started tracking whale wallet");

    let lastTimestamp = Math.floor(Date.now() / 1000);

    const timer = setInterval(async () => {
      try {
        const response = await axios.get(`${this.baseUrl}/events/accounts/${wallet}`, {
          params: {
            limit: 5,
            event_type: ["sale", "listing", "transfer"],
          },
          headers: { "x-api-key": this.apiKey || "" },
        });

        const activities = response.data.asset_events || [];
        for (const act of activities) {
          const timestamp = Math.floor(new Date(act.event_timestamp).getTime() / 1000);
          if (timestamp > lastTimestamp) {
            onActivity({
              type: act.event_type,
              from: act.from_address || wallet,
              to: act.to_address,
              collection: act.nft?.collection || act.nft?.contract,
              tokenId: act.nft?.identifier,
              price: act.payment?.quantity ? Number(act.payment.quantity) / 10**18 : undefined,
              timestamp,
            });
          }
        }

        if (activities.length > 0) {
          lastTimestamp = Math.floor(new Date(activities[0].timestamp).getTime() / 1000);
        }
      } catch (error: any) {
        logger.warn({ wallet, error: error.message }, "Whale tracker poll failed");
      }
    }, intervalMs);

    this.timers.set(wallet, timer);
  }

  /**
   * Stop tracking a whale wallet.
   */
  stopTracking(wallet: string): void {
    const timer = this.timers.get(wallet);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(wallet);
      this.trackedWallets.delete(wallet);
      logger.info({ wallet }, "Stopped tracking whale wallet");
    }
  }

  listTracked(): string[] {
    return Array.from(this.trackedWallets);
  }
}
