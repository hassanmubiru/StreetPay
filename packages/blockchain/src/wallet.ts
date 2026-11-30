import { ethers } from 'ethers';

/**
 * Load the agent wallet from a private key.
 * Validates format before use. NEVER logs or exposes the key.
 */
export function loadAgentWallet(privateKey: string, provider: ethers.Provider): ethers.Wallet {
  if (!privateKey) {
    throw new Error('Agent private key is empty — set AGENT_PRIVATE_KEY');
  }
  if (!privateKey.match(/^0x[0-9a-fA-F]{64}$/)) {
    throw new Error('Invalid private key format — expected 0x + 64 hex chars');
  }
  return new ethers.Wallet(privateKey, provider);
}

/**
 * Derive the public address for a private key without persisting it.
 */
export function addressFromPrivateKey(privateKey: string): string {
  if (!privateKey.match(/^0x[0-9a-fA-F]{64}$/)) {
    throw new Error('Invalid private key format');
  }
  return new ethers.Wallet(privateKey).address;
}
