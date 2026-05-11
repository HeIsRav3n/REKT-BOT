import { ethers } from "ethers";

export class NonceManager {
  private nextNonce: number | null = null;

  constructor(
    private readonly provider: ethers.Provider,
    private readonly address: string,
  ) {}

  async reserveNonce(): Promise<number> {
    if (this.nextNonce === null) {
      this.nextNonce = await this.provider.getTransactionCount(this.address, "pending");
    }
    const nonce = this.nextNonce;
    this.nextNonce += 1;
    return nonce;
  }

  async syncNonce(): Promise<void> {
    this.nextNonce = await this.provider.getTransactionCount(this.address, "pending");
  }
}
