import { ethers } from 'ethers';
import { PaymentStatus } from '@streetpay/shared';

export interface TxStatus {
  hash: string;
  status: PaymentStatus;
  blockNumber?: number;
  confirmations?: number;
  reverted?: boolean;
  revertReason?: string;
}

const POLL_INTERVAL_MS = 3_000;
const MAX_BACKOFF_MS = 30_000;

/**
 * Transaction monitor that polls for receipt status.
 * NEVER retries write operations — only reads receipts.
 */
export class TransactionMonitor {
  /**
   * Wait for a transaction to be mined and check its final status.
   * Returns after confirmation or timeout (60s default).
   */
  async waitForConfirmation(
    provider: ethers.Provider,
    hash: string,
    timeoutMs = 60_000,
  ): Promise<TxStatus> {
    const deadline = Date.now() + timeoutMs;
    let attempt = 0;

    while (Date.now() < deadline) {
      await sleep(Math.min(POLL_INTERVAL_MS * Math.pow(1.2, attempt), MAX_BACKOFF_MS));
      attempt++;

      try {
        const status = await this.getStatus(provider, hash);
        if (status.status === PaymentStatus.CONFIRMED || status.status === PaymentStatus.FAILED) {
          return status;
        }
      } catch (err) {
        // RPC error — keep trying until timeout
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes('timeout') && !msg.includes('ECONNREFUSED')) {
          throw err; // non-transient error
        }
      }
    }

    return { hash, status: PaymentStatus.FAILED, revertReason: 'Confirmation timeout' };
  }

  /**
   * Get the current status of a transaction.
   * Always reads from chain — never from cache.
   */
  async getStatus(provider: ethers.Provider, hash: string): Promise<TxStatus> {
    const receipt = await provider.getTransactionReceipt(hash);

    if (!receipt) {
      // Transaction submitted but not yet mined
      return { hash, status: PaymentStatus.PENDING };
    }

    if (receipt.status === 0) {
      return {
        hash,
        status: PaymentStatus.FAILED,
        blockNumber: receipt.blockNumber,
        confirmations: Number(await receipt.confirmations()),
        reverted: true,
        revertReason: 'Transaction reverted on-chain',
      };
    }

    return {
      hash,
      status: PaymentStatus.CONFIRMED,
      blockNumber: receipt.blockNumber,
      confirmations: Number(await receipt.confirmations()),
      reverted: false,
    };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
