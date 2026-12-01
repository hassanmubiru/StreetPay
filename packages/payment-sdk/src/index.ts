/**
 * @streetpay/payment-sdk
 *
 * Reusable TypeScript SDK for StreetPay Agent.
 * Provides typed wrappers for blockchain reads and API operations.
 *
 * Example:
 * ```typescript
 * import { StreetPaySDK } from '@streetpay/payment-sdk';
 *
 * const sdk = new StreetPaySDK({
 *   rpcUrl: 'https://rpc-test.qday.info',
 *   contractAddress: '0x...deployed vault...',
 *   apiUrl: 'http://localhost:3000',
 * });
 *
 * const balance = await sdk.readTusd8Balance('0x...');
 * console.log(balance.formatted); // "50.000000"
 * ```
 */
export * from './sdk.js';
export * from './types.js';
