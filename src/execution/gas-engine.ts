import { ethers } from "ethers";

export interface AggressiveGas {
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
}

export async function getAggressiveGas(provider: ethers.Provider): Promise<AggressiveGas> {
  const block = await provider.getBlock("pending");
  const baseFee = block?.baseFeePerGas ?? ethers.parseUnits("30", "gwei");
  const priority = ethers.parseUnits("15", "gwei");

  return {
    maxFeePerGas: baseFee * 2n + priority,
    maxPriorityFeePerGas: priority,
  };
}
