import { ethers } from "ethers";
import { logger } from "../core/logger";
import { SniperRuntime } from "../runtime/sniper-runtime";

const STATUS_FUNCTIONS = [
  "function publicSaleActive() view returns (bool)",
  "function saleActive() view returns (bool)",
  "function mintLive() view returns (bool)",
  "function publicMintOpen() view returns (bool)",
  "function paused() view returns (bool)",
];

export class AcoService {
  private readonly iface = new ethers.Interface(STATUS_FUNCTIONS);
  private timer: NodeJS.Timeout | null = null;
  private enabled = false;

  constructor(
    private readonly provider: ethers.Provider,
    private readonly runtime: SniperRuntime,
  ) {}

  start(intervalMs = 1000): boolean {
    if (this.enabled) {
      return false;
    }
    this.enabled = true;
    this.timer = setInterval(() => {
      this.tick().catch((error) => {
        logger.warn({ error: String(error) }, "ACO tick failed");
      });
    }, intervalMs);
    return true;
  }

  stop(): boolean {
    if (!this.enabled) {
      return false;
    }
    this.enabled = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    return true;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private async tick(): Promise<void> {
    const status = this.runtime.status();
    const target = status.targetContract;
    if (!target) return;

    for (const fn of STATUS_FUNCTIONS) {
      try {
        const fragment = this.iface.getFunction(fn);
        if (!fragment) continue;
        const data = this.iface.encodeFunctionData(fragment, []);
        const raw = await this.provider.call({ to: target, data });
        const [result] = this.iface.decodeFunctionResult(fragment, raw);

        if (fragment.name === "paused") {
          if (result === false) {
            this.runtime.start();
            return;
          }
        } else if (result === true) {
          this.runtime.start();
          return;
        }
      } catch {
        // Ignore unsupported status methods and keep probing.
      }
    }
  }
}
