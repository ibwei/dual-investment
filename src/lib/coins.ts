import { CACHE_TTL_MS, cached } from './cache';
import { clipErr } from './num';
import type { CoinRow, CoinsResponse, Venue } from './types';
import { fetchBinanceCoins } from './venues/binance';
import { fetchBitgetCoins } from './venues/bitget';
import { fetchOkxCoins } from './venues/okx';

const HOT = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'SUI', 'LTC'];

export async function coins(quote: string, fresh: boolean): Promise<CoinsResponse> {
  return cached(`coins:${quote}`, CACHE_TTL_MS, fresh, () => load(quote));
}

async function load(quote: string): Promise<CoinsResponse> {
  const errors: Record<Venue, string | null> = { bitget: null, okx: null, binance: null };
  const [bitget, okx, binance] = await Promise.all([
    fetchBitgetCoins().catch((e) => { errors.bitget = clipErr(e); return new Set<string>(); }),
    fetchOkxCoins(quote).catch((e) => { errors.okx = clipErr(e); return new Set<string>(); }),
    fetchBinanceCoins().catch((e) => { errors.binance = clipErr(e); return new Set<string>(); }),
  ]);
  const names = new Set<string>([...bitget, ...okx, ...binance]);
  const all: CoinRow[] = [...names].sort().map((coin) => ({
    coin,
    bitget: bitget.has(coin),
    okx: okx.has(coin),
    binance: binance.has(coin),
  }));
  const hot = HOT.filter((c) => names.has(c));
  return { quote, hot, all, errors };
}
