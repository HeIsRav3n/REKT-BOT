import { ethers } from "ethers";

export const COMMON_MINT_SIGS = [
  "function mint(uint256 quantity) payable",
  "function publicMint(uint256 amount) payable",
  "function mintNFT(uint256 numberOfTokens) payable",
  "function buy(uint256 _count) payable",
  "function allowlistMint(uint256 quantity, bytes32[] proof) payable",
  "function whitelistMint(uint256 quantity, bytes32[] proof) payable",
  "function presaleMint(uint256 quantity, bytes32[] proof) payable",
  "function allowlistMint(uint256 quantity, uint256 maxAllowance, bytes32[] proof) payable",
  "function whitelistMint(uint256 quantity, uint256 maxAllowance, bytes32[] proof) payable",
  "function presaleMint(uint256 quantity, uint256 maxAllowance, bytes32[] proof) payable",
];

export const mintInterface = new ethers.Interface(COMMON_MINT_SIGS);

export interface MintCallDescriptor {
  name: string;
  signature: string;
}

export function parseMintCall(data: string): MintCallDescriptor | null {
  try {
    const tx = mintInterface.parseTransaction({ data });
    if (!tx) {
      return null;
    }

    return {
      name: tx.name,
      signature: tx.fragment.format("sighash"),
    };
  } catch {
    return null;
  }
}

export function extractMintQuantity(data: string): number | null {
  try {
    const tx = mintInterface.parseTransaction({ data });
    if (!tx || tx.args.length === 0) {
      return null;
    }
    const quantity = tx.args[0];
    if (typeof quantity === "bigint") {
      return Number(quantity);
    }
    if (typeof quantity === "number") {
      return quantity;
    }
    return null;
  } catch {
    return null;
  }
}

export function encodeMintCalldata(
  signature: string,
  quantity: number,
  merkleProof: string[],
  merkleMaxAllowance: number,
): string {
  const fragment = mintInterface.getFunction(signature);
  if (!fragment) {
    throw new Error(`Unknown mint signature: ${signature}`);
  }

  const inputTypes = fragment.inputs.map((input) => input.type);
  if (inputTypes.length === 1 && inputTypes[0] === "uint256") {
    return mintInterface.encodeFunctionData(signature, [quantity]);
  }
  if (inputTypes.length === 2 && inputTypes[0] === "uint256" && inputTypes[1] === "bytes32[]") {
    if (merkleProof.length === 0) {
      throw new Error("Mint function requires Merkle proof but MERKLE_PROOF is empty");
    }
    return mintInterface.encodeFunctionData(signature, [quantity, merkleProof]);
  }
  if (
    inputTypes.length === 3 &&
    inputTypes[0] === "uint256" &&
    inputTypes[1] === "uint256" &&
    inputTypes[2] === "bytes32[]"
  ) {
    if (merkleProof.length === 0) {
      throw new Error("Mint function requires Merkle proof but MERKLE_PROOF is empty");
    }
    return mintInterface.encodeFunctionData(signature, [quantity, merkleMaxAllowance, merkleProof]);
  }

  throw new Error(`Unsupported mint function shape: ${signature}`);
}
