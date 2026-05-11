import { ethers } from "ethers";

export interface MintIntent {
  to: string;
  data: string;
  value: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  gasLimit: bigint;
  nonce: number;
  chainId: number;
}

export function toTransactionRequest(intent: MintIntent): ethers.TransactionRequest {
  return {
    to: intent.to,
    data: intent.data,
    value: intent.value,
    maxFeePerGas: intent.maxFeePerGas,
    maxPriorityFeePerGas: intent.maxPriorityFeePerGas,
    gasLimit: intent.gasLimit,
    nonce: intent.nonce,
    chainId: intent.chainId,
    type: 2,
  };
}
