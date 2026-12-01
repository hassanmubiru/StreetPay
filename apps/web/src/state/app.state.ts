import { signal } from '@streetui/reactivity';
import { AEVUM_CHAIN_ID, AEVUM_NETWORK_CONFIG } from '@streetpay/shared';
import type { Policy, Supplier, PaymentRequest, TransactionRecord, Business } from '@streetpay/shared';

// ── View routing ──────────────────────────────────────────────────────────────
export type AppView = 'dashboard' | 'wallet' | 'policies' | 'suppliers' | 'payments' | 'transactions' | 'activity';
export const currentView = signal<AppView>('dashboard');

// ── Wallet state ──────────────────────────────────────────────────────────────
export interface WalletState {
  connected: boolean;
  address: string;
  chainId: number;
  tusd8Balance: string;
  gasBalance: string;
  isCorrectNetwork: boolean;
  error: string | null;
}

export const walletState = signal<WalletState>({
  connected: false, address: '', chainId: 0,
  tusd8Balance: '0.000000', gasBalance: '0',
  isCorrectNetwork: false, error: null,
});

// ── Business state ────────────────────────────────────────────────────────────
export const currentBusiness = signal<Business | null>(null);
export const policies = signal<Policy[]>([]);
export const suppliers = signal<Supplier[]>([]);
export const paymentRequests = signal<PaymentRequest[]>([]);
export const transactions = signal<TransactionRecord[]>([]);

// ── API base URL ──────────────────────────────────────────────────────────────
export const apiBase = signal<string>('');  // empty = same origin via vite proxy

// ── EVM wallet connection ─────────────────────────────────────────────────────
declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      on: (event: string, cb: (...args: unknown[]) => void) => void;
    };
  }
}

export async function connectWallet(): Promise<void> {
  if (!window.ethereum) {
    walletState.set({ ...walletState.value, error: 'No EVM wallet detected. Install MetaMask.' });
    return;
  }

  try {
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' }) as string[];
    const address = accounts[0];
    if (!address) throw new Error('No accounts returned');

    const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' }) as string;
    const chainId = parseInt(chainIdHex, 16);
    const isCorrectNetwork = chainId === AEVUM_CHAIN_ID;

    // Fetch balances from API
    const resp = await fetch(`${apiBase.value}/api/wallet/${address}/balance`);
    const bal = resp.ok ? await resp.json() as { tusd8Balance: { formatted: string }; nativeBalance: { formatted: string } } : null;

    walletState.set({
      connected: true, address, chainId,
      tusd8Balance: bal?.tusd8Balance.formatted ?? '0.000000',
      gasBalance: bal?.nativeBalance.formatted ?? '0',
      isCorrectNetwork,
      error: isCorrectNetwork ? null : `Wrong network (chain ${chainId}). Switch to Aevum Testnet (44005).`,
    });
  } catch (err) {
    walletState.set({ ...walletState.value, error: String(err) });
  }
}

export async function switchToAevum(): Promise<void> {
  if (!window.ethereum) return;
  try {
    await window.ethereum.request({
      method: 'wallet_addEthereumChain',
      params: [AEVUM_NETWORK_CONFIG],
    });
  } catch (err) {
    console.error('Failed to switch network:', err);
  }
}
