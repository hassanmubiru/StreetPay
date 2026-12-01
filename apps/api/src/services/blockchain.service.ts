import { Injectable, container } from 'streetjs';
import { ethers } from 'ethers';
import {
  createAevumProvider,
  Tusd8Token,
  PaymentVaultClient,
  TransactionMonitor,
  loadAgentWallet,
  explorerTxUrl,
} from '@streetpay/blockchain';
import { PaymentStatus, RejectionReason } from '@streetpay/shared';
import type { OnChainPolicy, VerifyTransactionResponse } from '@streetpay/shared';

/**
 * Central blockchain service — provides typed access to the Aevum chain
 * for all controllers. Resolves singletons from the DI container.
 */
@Injectable()
export class BlockchainService {
  get provider(): ethers.AbstractProvider {
    // The cached provider instance per-process (IPv4-based)
    return getCachedProvider();
  }

  get tusd8(): Tusd8Token {
    return container.resolve(Tusd8Token);
  }

  get vault(): PaymentVaultClient | null {
    try {
      return container.resolve(PaymentVaultClient);
    } catch {
      return null;
    }
  }

  get monitor(): TransactionMonitor {
    return container.resolve(TransactionMonitor);
  }

  /**
   * Get an agent-signer-backed vault client (for executing payments).
   */
  get agentVault(): PaymentVaultClient | null {
    const key = process.env['AGENT_PRIVATE_KEY'];
    const addr = process.env['VAULT_CONTRACT_ADDRESS'];
    if (!key || !addr) return null;
    const wallet = loadAgentWallet(key, getCachedProvider());
    return new PaymentVaultClient(addr, wallet);
  }

  async getOnChainPolicy(contractPolicyId: bigint): Promise<OnChainPolicy | null> {
    const vault = this.vault;
    if (!vault) return null;
    try {
      return await vault.getPolicy(contractPolicyId);
    } catch {
      return null;
    }
  }

  async verifyTransaction(hash: string): Promise<VerifyTransactionResponse> {
    const status = await this.monitor.getStatus(this.provider, hash);
    let blockNumber: number | null = null;
    let timestamp: number | null = null;

    if (status.blockNumber) {
      blockNumber = status.blockNumber;
      const block = await this.provider.getBlock(blockNumber);
      if (block?.timestamp) timestamp = block.timestamp;
    }

    return {
      confirmed: status.status === PaymentStatus.CONFIRMED,
      blockNumber,
      timestamp,
      status: status.status,
      explorerUrl: explorerTxUrl(hash),
    };
  }
}

// Module-level provider cache (single IPv4 provider per process)
let _provider: ethers.AbstractProvider | null = null;
function getCachedProvider(): ethers.AbstractProvider {
  if (!_provider) {
    _provider = createAevumProvider(process.env['AEVUM_RPC_URL']);
  }
  return _provider;
}
