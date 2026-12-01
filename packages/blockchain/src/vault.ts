import { ethers } from 'ethers';
import { AGENT_PAYMENT_VAULT_ABI } from '@streetpay/shared';
import type { OnChainPolicy } from '@streetpay/shared';

export interface CreatePolicyParams {
  agent: string;
  token: string;
  maxPayment: bigint;
  totalBudget: bigint;
  expiryTimestamp: number;
}

export interface PolicyCreatedResult {
  policyId: bigint;
  txHash: string;
  receipt: ethers.TransactionReceipt;
}

/**
 * Typed client for the AgentPaymentVault smart contract.
 */
export class PaymentVaultClient {
  private readonly contract: ethers.Contract;
  readonly address: string;

  constructor(
    contractAddress: string,
    signerOrProvider: ethers.Signer | ethers.Provider,
  ) {
    this.address = contractAddress;
    this.contract = new ethers.Contract(
      contractAddress,
      AGENT_PAYMENT_VAULT_ABI as unknown as string[],
      signerOrProvider,
    );
  }

  // ── Write Operations ──────────────────────────────────────────────────────

  /**
   * Create a new agent payment policy. Returns the new policy ID parsed from events.
   */
  async createPolicy(params: CreatePolicyParams): Promise<PolicyCreatedResult> {
    const tx: ethers.TransactionResponse = await this.contract.createPolicy(
      params.agent,
      params.token,
      params.maxPayment,
      params.totalBudget,
      params.expiryTimestamp,
    );
    const receipt = await tx.wait(1);
    if (!receipt) throw new Error('No receipt for createPolicy transaction');

    // Parse policy ID from PolicyCreated event
    const iface = new ethers.Interface(AGENT_PAYMENT_VAULT_ABI as unknown as string[]);
    let policyId = 0n;
    for (const log of receipt.logs) {
      try {
        const parsed = iface.parseLog({ topics: [...log.topics], data: log.data });
        if (parsed?.name === 'PolicyCreated') {
          policyId = parsed.args[0] as bigint;
          break;
        }
      } catch {
        // skip non-matching logs
      }
    }

    return { policyId, txHash: receipt.hash, receipt };
  }

  async addSupplier(
    policyId: bigint,
    supplier: string,
  ): Promise<ethers.TransactionReceipt> {
    const tx: ethers.TransactionResponse = await this.contract.addSupplier(policyId, supplier);
    const receipt = await tx.wait(1);
    if (!receipt) throw new Error('No receipt for addSupplier transaction');
    return receipt;
  }

  async removeSupplier(
    policyId: bigint,
    supplier: string,
  ): Promise<ethers.TransactionReceipt> {
    const tx: ethers.TransactionResponse = await this.contract.removeSupplier(policyId, supplier);
    const receipt = await tx.wait(1);
    if (!receipt) throw new Error('No receipt for removeSupplier transaction');
    return receipt;
  }

  /**
   * Fund a policy. Caller must have approved this contract for at least `amount` tokens first.
   */
  async fundPolicy(
    policyId: bigint,
    amount: bigint,
  ): Promise<ethers.TransactionReceipt> {
    const tx: ethers.TransactionResponse = await this.contract.fundPolicy(policyId, amount);
    const receipt = await tx.wait(1);
    if (!receipt) throw new Error('No receipt for fundPolicy transaction');
    return receipt;
  }

  /**
   * Execute a supplier payment. Called by the agent signer.
   */
  async executePayment(
    policyId: bigint,
    recipient: string,
    amount: bigint,
    paymentReference: string, // hex string keccak256 hash
  ): Promise<ethers.TransactionReceipt> {
    const tx: ethers.TransactionResponse = await this.contract.executePayment(
      policyId,
      recipient,
      amount,
      paymentReference,
    );
    const receipt = await tx.wait(1);
    if (!receipt) throw new Error('No receipt for executePayment transaction');
    return receipt;
  }

  async revokePolicy(policyId: bigint): Promise<ethers.TransactionReceipt> {
    const tx: ethers.TransactionResponse = await this.contract.revokePolicy(policyId);
    const receipt = await tx.wait(1);
    if (!receipt) throw new Error('No receipt for revokePolicy transaction');
    return receipt;
  }

  async withdrawFunds(
    policyId: bigint,
    amount: bigint,
  ): Promise<ethers.TransactionReceipt> {
    const tx: ethers.TransactionResponse = await this.contract.withdrawFunds(policyId, amount);
    const receipt = await tx.wait(1);
    if (!receipt) throw new Error('No receipt for withdrawFunds transaction');
    return receipt;
  }

  // ── Read Operations ───────────────────────────────────────────────────────

  async getPolicy(policyId: bigint): Promise<OnChainPolicy> {
    const p = await this.contract.getPolicy(policyId);
    return {
      policyId: Number(policyId),
      owner: p[0] as string,
      agent: p[1] as string,
      token: p[2] as string,
      maxPayment: p[3] as bigint,
      totalBudget: p[4] as bigint,
      totalSpent: p[5] as bigint,
      fundedBalance: p[6] as bigint,
      expiry: Number(p[7]),
      active: p[8] as boolean,
    };
  }

  async isSupplierAuthorized(policyId: bigint, supplier: string): Promise<boolean> {
    return (await this.contract.isSupplierAuthorized(policyId, supplier)) as boolean;
  }

  async isReferenceUsed(policyId: bigint, ref: string): Promise<boolean> {
    return (await this.contract.isReferenceUsed(policyId, ref)) as boolean;
  }

  async getOwnerPolicies(owner: string): Promise<bigint[]> {
    return (await this.contract.getOwnerPolicies(owner)) as bigint[];
  }

  /**
   * Listen for PaymentExecuted events on a policy.
   */
  onPaymentExecuted(
    policyId: bigint,
    callback: (policyId: bigint, agent: string, recipient: string, amount: bigint, ref: string) => void,
  ): () => void {
    const filter = this.contract.filters.PaymentExecuted(policyId);
    const handler = (pid: bigint, agent: string, recipient: string, amount: bigint, ref: string) => {
      callback(pid, agent, recipient, amount, ref);
    };
    void this.contract.on(filter, handler);
    return () => { void this.contract.off(filter, handler); };
  }
}
