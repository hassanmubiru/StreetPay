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
import { PaymentStatus } from '@streetpay/shared';
import type { OnChainPolicy, VerifyTransactionResponse } from '@streetpay/shared';

/**
 * Central blockchain service — provides typed access to the Aevum chain
 * for all controllers. Resolves singletons from the DI container.
 *
 * Two signers:
 *   - Owner  (OWNER_PRIVATE_KEY):  creates/funds/revokes policies, adds suppliers.
 *   - Agent  (AGENT_PRIVATE_KEY):  executes payments only.
 */
@Injectable()
export class BlockchainService {
  get provider(): ethers.AbstractProvider {
    return getCachedProvider();
  }

  get tusd8(): Tusd8Token {
    return container.resolve(Tusd8Token);
  }

  /** Read-only vault client (contract reads: getPolicy, isSupplierAuthorized...). */
  get vault(): PaymentVaultClient | null {
    try {
      return container.resolve(PaymentVaultClient);
    } catch {
      return null;
    }
  }

  /** Owner-signer vault client — policy lifecycle operations. */
  get ownerVault(): PaymentVaultClient | null {
    const wallet = getCachedOwnerWallet();
    const addr = process.env['VAULT_CONTRACT_ADDRESS'];
    if (!wallet || !addr) return null;
    return new PaymentVaultClient(addr, wallet);
  }

  /** Owner signer for tUSD8 approvals (funding). */
  get ownerSigner(): ethers.Wallet | null {
    return getCachedOwnerWallet();
  }

  /** Agent-signer vault client — payment execution only. */
  get agentVault(): PaymentVaultClient | null {
    const wallet = getCachedAgentWallet();
    const addr = process.env['VAULT_CONTRACT_ADDRESS'];
    if (!wallet || !addr) return null;
    return new PaymentVaultClient(addr, wallet);
  }

  get monitor(): TransactionMonitor {
    return container.resolve(TransactionMonitor);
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
let _ownerWallet: ethers.Wallet | null = null;
let _agentWallet: ethers.Wallet | null = null;

function getCachedProvider(): ethers.AbstractProvider {
  if (!_provider) {
    _provider = createAevumProvider(process.env['AEVUM_RPC_URL']);
  }
  return _provider;
}

function getCachedOwnerWallet(): ethers.Wallet | null {
  const key = process.env['OWNER_PRIVATE_KEY'];
  if (!key) return null;
  if (!_ownerWallet) {
    // Wrap in NonceManager so nonces are always fetched from chain,
    // preventing stale-nonce errors after server restart.
    const rawWallet = loadAgentWallet(key, getCachedProvider());
    _ownerWallet = rawWallet;
    // Reset nonce manager to fetch current nonce from chain on next tx
    _ownerWallet = new ethers.Wallet(key, getCachedProvider()) as ethers.Wallet;
  }
  return _ownerWallet;
}

function getCachedAgentWallet(): ethers.Wallet | null {
  const key = process.env['AGENT_PRIVATE_KEY'];
  if (!key) return null;
  if (!_agentWallet) {
    _agentWallet = new ethers.Wallet(key, getCachedProvider()) as ethers.Wallet;
  }
  return _agentWallet;
}
