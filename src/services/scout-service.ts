import { ethers } from "ethers";
import axios from "axios";

const SCOUT_ABI = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function totalSupply() view returns (uint256)",
  "function maxSupply() view returns (uint256)",
  "function owner() view returns (address)",
  "function saleActive() view returns (bool)",
  "function publicSaleActive() view returns (bool)",
  "function publicMintOpen() view returns (bool)",
  "function isPublicSaleActive() view returns (bool)",
  "function mintingStarted() view returns (bool)",
  "function state() view returns (uint256)",
  "function paused() view returns (bool)",
];

export interface ScoutReport {
  contract: string;
  name?: string;
  symbol?: string;
  totalSupply?: string;
  maxSupply?: string;
  owner?: string;
  saleActive?: boolean;
  paused?: boolean;
  floorPrice?: number;
  holderCount?: number;
  onChainSupply?: string;
  notes: string[];
}

export class ScoutService {
  private readonly iface = new ethers.Interface(SCOUT_ABI);
  private readonly openseaUrl = "https://api.opensea.io/api/v2";

  constructor(
    private readonly provider: ethers.Provider,
    private readonly apiKey?: string,
  ) {}

  async analyze(contract: string): Promise<ScoutReport> {
    const report: ScoutReport = {
      contract,
      notes: [],
    };

    // OpenSea Data
    try {
      const res = await axios.get(`${this.openseaUrl}/chain/ethereum/contract/${contract}`, {
        headers: { "x-api-key": this.apiKey || "" },
      });
      const data = res.data;
      if (data) {
        report.name = data.name;
        report.symbol = data.symbol;
        report.onChainSupply = data.total_supply?.toString();
        // OpenSea v2 contract endpoint doesn't always return floor price.
        // We might need the collection slug for that.
      }

      if (data.collection) {
        const colRes = await axios.get(`${this.openseaUrl}/collections/${data.collection}`, {
          headers: { "x-api-key": this.apiKey || "" },
        });
        const col = colRes.data;
        if (col) {
          // OpenSea v2 uses different fields for floor price
          // Placeholder for OpenSea floor price logic
          // report.floorPrice = col.stats?.floor_price;
        }
      }
    } catch (err) {
      report.notes.push("OpenSea data unavailable (Check API Key)");
    }

    report.name = await this.readString(contract, "name()");
    report.symbol = await this.readString(contract, "symbol()");
    report.totalSupply = await this.readBigint(contract, "totalSupply()");
    report.maxSupply = await this.readBigint(contract, "maxSupply()");
    report.owner = await this.readAddress(contract, "owner()");

    const saleChecks = [
      await this.readBool(contract, "saleActive()"),
      await this.readBool(contract, "publicSaleActive()"),
      await this.readBool(contract, "publicMintOpen()"),
      await this.readBool(contract, "isPublicSaleActive()"),
      await this.readBool(contract, "mintingStarted()"),
    ].filter((value): value is boolean => typeof value === "boolean");

    const stateValue = await this.readBigint(contract, "state()");
    if (stateValue) {
      const stateNum = Number(stateValue);
      // Commonly 1=Public, 2=Active, etc. in many NFT standards
      if (stateNum > 0) {
        saleChecks.push(true);
        report.notes.push(`Detected active state enum: ${stateNum}`);
      }
    }

    if (saleChecks.length > 0) {
      report.saleActive = saleChecks.some(Boolean);
    }

    const paused = await this.readBool(contract, "paused()");
    if (typeof paused === "boolean") {
      report.paused = paused;
    }

    return report;
  }

  private async readString(contract: string, signature: string): Promise<string | undefined> {
    const fn = this.iface.getFunction(signature);
    if (!fn) return undefined;
    try {
      const data = this.iface.encodeFunctionData(fn, []);
      const raw = await this.provider.call({ to: contract, data });
      const [value] = this.iface.decodeFunctionResult(fn, raw);
      return typeof value === "string" ? value : undefined;
    } catch {
      return undefined;
    }
  }

  private async readBigint(contract: string, signature: string): Promise<string | undefined> {
    const fn = this.iface.getFunction(signature);
    if (!fn) return undefined;
    try {
      const data = this.iface.encodeFunctionData(fn, []);
      const raw = await this.provider.call({ to: contract, data });
      const [value] = this.iface.decodeFunctionResult(fn, raw);
      return typeof value === "bigint" ? value.toString() : undefined;
    } catch {
      return undefined;
    }
  }

  private async readAddress(contract: string, signature: string): Promise<string | undefined> {
    const fn = this.iface.getFunction(signature);
    if (!fn) return undefined;
    try {
      const data = this.iface.encodeFunctionData(fn, []);
      const raw = await this.provider.call({ to: contract, data });
      const [value] = this.iface.decodeFunctionResult(fn, raw);
      return typeof value === "string" ? value : undefined;
    } catch {
      return undefined;
    }
  }

  private async readBool(contract: string, signature: string): Promise<boolean | undefined> {
    const fn = this.iface.getFunction(signature);
    if (!fn) return undefined;
    try {
      const data = this.iface.encodeFunctionData(fn, []);
      const raw = await this.provider.call({ to: contract, data });
      const [value] = this.iface.decodeFunctionResult(fn, raw);
      return typeof value === "boolean" ? value : undefined;
    } catch {
      return undefined;
    }
  }
}
