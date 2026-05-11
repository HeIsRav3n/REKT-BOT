import { ethers } from "ethers";
import { logger } from "../core/logger";

/**
 * Wallet Manager Service
 * Handles batch transfers (Disperse) and NFT consolidation (Sweep).
 */
export class WalletManagerService {
  constructor(private readonly provider: ethers.Provider) {}

  /**
   * Disperse ETH from a master wallet to multiple sub-wallets.
   */
  async disperseEth(masterSigner: ethers.Signer, recipients: string[], amountsEth: string[]): Promise<void> {
    if (recipients.length !== amountsEth.length) {
      throw new Error("Recipients and amounts length mismatch");
    }

    logger.info({ count: recipients.length }, "Initiating batch ETH dispersal");
    for (let i = 0; i < recipients.length; i++) {
      try {
        const tx = await masterSigner.sendTransaction({
          to: recipients[i],
          value: ethers.parseEther(amountsEth[i]),
        });
        await tx.wait();
        logger.info({ to: recipients[i], amount: amountsEth[i] }, "Dispersed ETH to wallet");
      } catch (error) {
        logger.error({ to: recipients[i], error: String(error) }, "Failed to disperse ETH");
      }
    }
  }

  /**
   * Sweep NFTs from burner wallets back to a master wallet.
   */
  async consolidateNfts(burners: ethers.Signer[], masterAddress: string, contractAddress: string, tokenIds: string[]): Promise<void> {
    logger.info({ count: burners.length }, "Initiating NFT consolidation");
    const abi = ["function safeTransferFrom(address from, address to, uint256 tokenId)"];
    
    for (let i = 0; i < burners.length; i++) {
      try {
        const contract = new ethers.Contract(contractAddress, abi, burners[i]);
        const burnerAddress = await burners[i].getAddress();
        const tx = await contract.safeTransferFrom(burnerAddress, masterAddress, tokenIds[i]);
        await tx.wait();
        logger.info({ from: burnerAddress, tokenId: tokenIds[i] }, "Consolidated NFT to master");
      } catch (error) {
        logger.error({ tokenId: tokenIds[i], error: String(error) }, "Failed to consolidate NFT");
      }
    }
  }
}
