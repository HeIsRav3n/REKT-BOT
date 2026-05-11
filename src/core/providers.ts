import { ethers } from "ethers";
import { config } from "./config";

export function createProvider(): ethers.Provider {
  const httpProviders = config.httpRpcUrls.map((url) => new ethers.JsonRpcProvider(url));
  
  if (httpProviders.length === 0) {
    throw new Error("No HTTP RPC providers configured. Set HTTP_RPC_URLS in .env");
  }

  // Use the first HTTP provider for stability
  return httpProviders[0];
}

export function createWallet(provider: ethers.Provider): ethers.Wallet {
  return new ethers.Wallet(config.PRIVATE_KEY, provider);
}
