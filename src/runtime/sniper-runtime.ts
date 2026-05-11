import { logger } from "../core/logger";
import { SniperEngine } from "../strategy/sniper-engine";
import { MintCallDescriptor } from "../strategy/mint-selector";

export class SniperRuntime {
  constructor(private readonly sniper: SniperEngine) {}

  start(): boolean {
    if (this.sniper.isArmed()) {
      return false;
    }
    const settings = this.sniper.getSettings();
    this.sniper.arm(settings.targetContract);
    return true;
  }

  stop(): boolean {
    if (!this.sniper.isArmed()) {
      return false;
    }
    this.sniper.disarm();
    return true;
  }

  status(): {
    armed: boolean;
    targetContract: string;
    maxMintQuantity: number;
    maxMintPriceEth: number;
    merkleProofCount: number;
    merkleMaxAllowance: number;
  } {
    return {
      armed: this.sniper.isArmed(),
      ...this.sniper.getSettings(),
    };
  }

  isArmed(): boolean {
    return this.sniper.isArmed();
  }

  getSettings() {
    return this.sniper.getSettings();
  }

  setTarget(targetContract: string): void {
    this.sniper.setTargetContract(targetContract);
    if (this.sniper.isArmed()) {
      this.sniper.arm(targetContract);
    }
  }

  setQuantity(quantity: number): void {
    this.sniper.setMintQuantity(quantity);
  }

  setMaxPrice(maxPriceEth: number): void {
    this.sniper.setMaxMintPriceEth(maxPriceEth);
  }

  setMerkleProof(proof: string[]): void {
    this.sniper.setMerkleProof(proof);
  }

  clearMerkleProof(): void {
    this.sniper.clearMerkleProof();
  }

  setMerkleAllowance(allowance: number): void {
    this.sniper.setMerkleMaxAllowance(allowance);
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
    await this.sniper.executeMintCall(mintCall, overrides);
  }

  safeStatusText(): string {
    const status = this.status();
    return [
      `Status: ${status.armed ? "ARMED" : "DISARMED"}`,
      `Target: ${status.targetContract}`,
      `Qty: ${status.maxMintQuantity}`,
      `Max Price ETH: ${status.maxMintPriceEth}`,
      `Merkle Proof Nodes: ${status.merkleProofCount}`,
      `Merkle Allowance: ${status.merkleMaxAllowance}`,
    ].join("\n");
  }

  shutdown(): void {
    if (this.sniper.isArmed()) {
      this.sniper.disarm();
      logger.info("Runtime shutdown disarmed sniper");
    }
  }
}
