import { ethers } from 'ethers';
import { AEVUM_RPC_URL, AEVUM_CHAIN_ID } from '@streetpay/shared';
import { request as httpsRequest } from 'node:https';
import { request as httpRequest } from 'node:http';
import { Agent as HttpsAgent } from 'node:https';
import { Agent as HttpAgent } from 'node:http';

/**
 * Create a JSON-RPC provider for Aevum Testnet.
 *
 * Uses a custom transport that forces IPv4 connections. The default
 * Node.js fetch implementation may try IPv6 first; since the Aevum RPC
 * endpoint is only reachable on IPv4 from this environment, we route
 * all requests through node:https with `family: 4`.
 */
export function createAevumProvider(rpcUrl?: string): ethers.AbstractProvider {
  const url = rpcUrl ?? AEVUM_RPC_URL;
  return new IPv4JsonRpcProvider(url, AEVUM_CHAIN_ID);
}

/**
 * JsonRpcProvider subclass that sends all requests via node:https
 * with IPv4 forced. Required on hosts where IPv6 routing to Aevum is broken.
 */
class IPv4JsonRpcProvider extends ethers.JsonRpcProvider {
  private readonly _rpcUrl: string;

  constructor(url: string, chainId: number) {
    // Pass a static network to prevent auto-detection (which uses internal fetch)
    super(url, { chainId, name: 'aevum-testnet' }, { staticNetwork: true });
    this._rpcUrl = url;
  }

  override async _send(payload: ethers.JsonRpcPayload | ethers.JsonRpcPayload[]): Promise<ethers.JsonRpcResult[]> {
    const body = JSON.stringify(payload);
    const responseText = await sendIPv4Post(this._rpcUrl, body);
    const result = JSON.parse(responseText) as ethers.JsonRpcResult | ethers.JsonRpcResult[];
    return Array.isArray(result) ? result : [result];
  }
}

/**
 * Send a POST request via node:http(s) with IPv4 forced (for remote https).
 */
function sendIPv4Post(url: string, body: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === 'https:';
    const request = isHttps ? httpsRequest : httpRequest;
    const options = {
      hostname: parsed.hostname,
      port: parseInt(parsed.port || (isHttps ? '443' : '80'), 10),
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
      agent: isHttps ? new HttpsAgent({ family: 4 }) : new HttpAgent(),
      timeout: 30_000,
    };

    const req = request(options, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('RPC request timeout'));
    });

    req.write(body);
    req.end();
  });
}

/**
 * Verify the provider is connected to Aevum Testnet (Chain ID 44005).
 */
export async function verifyAevumConnection(
  provider: ethers.AbstractProvider,
): Promise<{ connected: boolean; chainId: number; blockNumber: number }> {
  try {
    const [network, blockNumber] = await Promise.all([
      provider.getNetwork(),
      provider.getBlockNumber(),
    ]);
    return {
      connected: Number(network.chainId) === AEVUM_CHAIN_ID,
      chainId: Number(network.chainId),
      blockNumber,
    };
  } catch {
    return { connected: false, chainId: 0, blockNumber: 0 };
  }
}
