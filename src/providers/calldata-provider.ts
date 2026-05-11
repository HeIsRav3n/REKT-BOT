import { MintCallDescriptor } from "../strategy/mint-selector";

export interface CalldataContext {
  walletAddress: string;
  targetContract: string;
  quantity: number;
  maxMintPriceEth: number;
  merkleProof: string[];
  merkleMaxAllowance: number;
  mintCall: MintCallDescriptor;
}

export interface PreparedCalldata {
  to: string;
  data: string;
  value: bigint;
}

export interface CalldataProvider {
  name: string;
  prepare(context: CalldataContext): Promise<PreparedCalldata | null>;
}
