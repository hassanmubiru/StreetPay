// Verified via cast call on 2026-11-30:
// cast chain-id --rpc-url https://rpc-test.qday.info => 44005
// cast call 0x456569838f1d43009A91ebA4263147Afd7233483 "symbol()(string)" => "tUSD8"
// cast call 0x456569838f1d43009A91ebA4263147Afd7233483 "decimals()(uint8)" => 6
// cast block-number --rpc-url https://rpc-test.qday.info => 4540429

export const AEVUM_CHAIN_ID = 44005;
export const AEVUM_RPC_URL = 'https://rpc-test.qday.info';
export const AEVUM_EXPLORER_URL = 'https://explorer-test.qday.info';
export const AEVUM_NATIVE_TOKEN = 'tQDAY';
export const AEVUM_STABLECOIN = 'tUSD8';

export const TUSD8_ADDRESS = '0x456569838f1d43009A91ebA4263147Afd7233483';
export const TUSD8_DECIMALS = 6;
export const TUSD8_SCALE = 10n ** 6n; // 1 tUSD8 = 1_000_000 raw units

// Network config for wallet_addEthereumChain
export const AEVUM_NETWORK_CONFIG = {
  chainId: `0x${AEVUM_CHAIN_ID.toString(16)}`, // '0xABE5'
  chainName: 'Aevum Testnet',
  nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 },
  rpcUrls: [AEVUM_RPC_URL],
  blockExplorerUrls: [AEVUM_EXPLORER_URL],
} as const;
