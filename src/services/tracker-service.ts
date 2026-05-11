import axios from "axios";
import { logger } from "../core/logger";

/**
 * Tracker Service
 * Monitors floor prices, volume spikes, and whale activities.
 */
export class TrackerService {
  private readonly baseUrl = "https://api.opensea.io/api/v2";
  private timers = new Map<string, NodeJS.Timeout>();

  constructor(private readonly apiKey?: string) {}

  /**
   * Start tracking a collection's floor price.
   */
  startFloorTracker(collection: string, callback: (floor: number) => void, intervalMs = 60000): void {
    if (this.timers.has(collection)) return;

    logger.info({ collection }, "Starting OpenSea floor tracker");
    const timer = setInterval(async () => {
      try {
        const response = await axios.get(`${this.baseUrl}/chain/ethereum/contract/${collection}`, {
          headers: { "x-api-key": this.apiKey || "" },
        });

        // OpenSea v2 contract response doesn't have floor price directly.
        // We need the slug from it.
        const slug = response.data.collection;
        if (slug) {
          const colRes = await axios.get(`${this.baseUrl}/collections/${slug}`, {
            headers: { "x-api-key": this.apiKey || "" },
          });
          const floor = colRes.data.total_supply > 0 ? colRes.data.floor_price : 0;
          if (floor !== undefined) {
            callback(floor);
          }
        }
      } catch (error) {
        logger.warn({ collection, error: String(error) }, "OpenSea floor tracker failed");
      }
    }, intervalMs);

    this.timers.set(collection, timer);
  }

  /**
   * Stop tracking a collection.
   */
  stopTracker(collection: string): void {
    const timer = this.timers.get(collection);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(collection);
      logger.info({ collection }, "Stopped tracker");
    }
  }

  /**
   * whale tracking logic (mempool based or API based)
   */
  async checkWhaleActivity(wallet: string): Promise<void> {
    // Logic for tracking whale listings, sales, and sweeps
  }
}
