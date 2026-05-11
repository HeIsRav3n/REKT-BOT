import { ethers } from "ethers";
import { MintIntent, toTransactionRequest } from "../types/mint";

export interface SimulationResult {
  ok: boolean;
  error?: string;
}

export async function simulateMint(
  provider: ethers.Provider,
  from: string,
  intent: MintIntent,
): Promise<SimulationResult> {
  const tx = toTransactionRequest(intent);
  try {
    await provider.call({ ...tx, from });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: message };
  }
}
