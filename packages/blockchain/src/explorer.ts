import { AEVUM_EXPLORER_URL } from '@streetpay/shared';

export function explorerTxUrl(hash: string): string {
  return `${AEVUM_EXPLORER_URL}/tx/${hash}`;
}

export function explorerAddressUrl(address: string): string {
  return `${AEVUM_EXPLORER_URL}/address/${address}`;
}

export function truncateHash(hash: string): string {
  if (hash.length <= 20) return hash;
  return `${hash.slice(0, 10)}...${hash.slice(-8)}`;
}

export function truncateAddress(address: string): string {
  if (address.length <= 10) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
