import { ethers } from "ethers";
import { CalldataContext, CalldataProvider, PreparedCalldata } from "./calldata-provider";
import { encodeMintCalldata } from "../strategy/mint-selector";

export class LocalAbiCalldataProvider implements CalldataProvider {
  name = "local-abi";

  async prepare(context: CalldataContext): Promise<PreparedCalldata> {
    const data = encodeMintCalldata(
      context.mintCall.signature,
      context.quantity,
      context.merkleProof,
      context.merkleMaxAllowance,
    );

    return {
      to: context.targetContract,
      data,
      value: ethers.parseEther(context.maxMintPriceEth.toString()),
    };
  }
}
