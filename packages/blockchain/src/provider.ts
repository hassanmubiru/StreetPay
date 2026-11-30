import { ethers } from 'ethers';
import { AEVUM_RPC_URL, AEVUM_CHAIN_ID } from '@streetpay/shared';

/**
 * Create a JSON-RPC provider connected to Aevum Testnet.
 */
export function createAevumProvider(rpcUrl?: string): ethers.JsonRpcProvider {
  return new ethers.JsonRpcProvider(rpcUrl ?? AEVUM_RPC_URL, {
    chainId: AEVUM_CHAIN_ID,
    name: 'aevum-testnet',
  });
}

/**
 * Verify that the provider is connected to Aevum Testnet (Chain ID 44005).
 */
export async function verifyAevumConnection(
  provider: ethers.JsonRpcProvider,
): Promise<{ connected: boolean; chainId: number; blockNumber: number }> {
  try {
    const [network, blockNumber] = await Promise.all([
      provider.getNetwork(),
      provider.getBlockNumber(),
    ]);
    return {
      connected: Number(network.chainId) === AEVUM_CHAIN_ID,
      chainId: Number(network.chainId),
      blockNumber,
    };
  } catch (err) {
    return { connected: false, chainId: 0, blockNumber: 0 };
  }
}
