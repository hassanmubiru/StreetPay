import { ethers } from 'ethers';
import { TUSD8_ADDRESS, TUSD8_DECIMALS } from '@streetpay/shared';

const ERC20_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function transfer(address to, uint256 amount) returns (bool)',
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
];

export interface TokenMetadata {
  name: string;
  symbol: string;
  decimals: number;
}

/** Resolve the tUSD8 token address — env override wins (local mock / redeployments). */
export function resolveTusd8Address(): string {
  const env = process.env['TUSD8_ADDRESS'];
  return env && env.length > 0 ? env : TUSD8_ADDRESS;
}

/**
 * tUSD8 stablecoin wrapper on Aevum Testnet.
 * Handles conversion between human-readable amounts and raw bigint units.
 */
export class Tusd8Token {
  private readonly contract: ethers.Contract;
  readonly address: string;

  constructor(providerOrSigner: ethers.Provider | ethers.Signer) {
    this.address = resolveTusd8Address();
    this.contract = new ethers.Contract(this.address, ERC20_ABI, providerOrSigner);
  }

  async balanceOf(address: string): Promise<bigint> {
    return (await this.contract.balanceOf(address)) as bigint;
  }

  async allowance(owner: string, spender: string): Promise<bigint> {
    return (await this.contract.allowance(owner, spender)) as bigint;
  }

  /**
   * Approve the spender to transfer up to `amount` raw units.
   * Requires a Signer. Returns the transaction receipt after 1 confirmation.
   */
  async approve(
    signer: ethers.Signer,
    spender: string,
    amount: bigint,
  ): Promise<ethers.TransactionReceipt> {
    const contract = new ethers.Contract(this.address, ERC20_ABI, signer);
    const tx = await contract.approve(spender, amount);
    return await tx.wait(1);
  }

  async metadata(): Promise<TokenMetadata> {
    const [name, symbol, decimals] = await Promise.all([
      this.contract.name() as Promise<string>,
      this.contract.symbol() as Promise<string>,
      this.contract.decimals() as Promise<number>,
    ]);
    return { name, symbol, decimals: Number(decimals) };
  }

  /** Convert raw bigint units to a human-readable tUSD8 string (6 decimal places). */
  formatAmount(raw: bigint): string {
    const whole = raw / 10n ** BigInt(TUSD8_DECIMALS);
    const frac = raw % 10n ** BigInt(TUSD8_DECIMALS);
    return `${whole.toString()}.${frac.toString().padStart(TUSD8_DECIMALS, '0')}`;
  }

  /** Parse a human-readable tUSD8 string into raw bigint units. */
  parseAmount(human: string): bigint {
    if (!/^\d+(\.\d{1,6})?$/.test(human)) {
      throw new Error(`Invalid tUSD8 amount format: "${human}"`);
    }
    return ethers.parseUnits(human, TUSD8_DECIMALS);
  }

  /** Truncate an address for display: 0x1234...abcd */
  static truncateAddress(address: string): string {
    if (address.length <= 10) return address;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  }
}
