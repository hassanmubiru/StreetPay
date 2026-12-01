import { Controller, Get, ApiOperation, container } from 'streetjs';
import type { StreetContext } from 'streetjs';
import { Tusd8Token } from '@streetpay/blockchain';
import { createAevumProvider } from '@streetpay/blockchain';
import { AEVUM_CHAIN_ID } from '@streetpay/shared';
import type { WalletBalanceResponse } from '@streetpay/shared';

@Controller('/api/wallet')
export class WalletController {
  @Get('/:address/balance')
  @ApiOperation({ summary: 'Get tUSD8 and native balances for an address', tags: ['wallet'] })
  async getBalance(ctx: StreetContext): Promise<void> {
    const address = ctx.params['address'];
    if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) {
      ctx.json({ error: { code: 'INVALID_ADDRESS', message: 'Invalid Ethereum address' } }, 400);
      return;
    }

    try {
      let tusd8 = container.resolve(Tusd8Token);
      const provider = createAevumProvider();

      const [rawTusd8, rawNative] = await Promise.all([
        tusd8.balanceOf(address),
        provider.getBalance(address),
      ]);

      const response: WalletBalanceResponse = {
        address,
        network: 'Aevum Testnet',
        chainId: AEVUM_CHAIN_ID,
        tusd8Balance: {
          raw: rawTusd8.toString(),
          formatted: tusd8.formatAmount(rawTusd8),
        },
        nativeBalance: {
          raw: rawNative.toString(),
          formatted: (Number(rawNative) / 1e18).toFixed(6),
        },
      };

      ctx.json(response);
    } catch (err) {
      ctx.json({
        error: {
          code: 'BLOCKCHAIN_ERROR',
          message: 'Failed to read on-chain balances',
          details: { reason: String(err) },
        },
      }, 502);
    }
  }
}
