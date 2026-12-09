import { CACHE_TTL_MS, cached } from './cache';
import { clipErr } from './num';
import type { CoinRow, CoinsResponse, Venue } from './types';
import { fetchBinanceCoins } from './venues/binance';
import { fetchBitgetCoins } from './venues/bitget';
import { fetchBybitCoins } from './venues/bybit';
import { fetchGateCoins } from './venues/gate';
import { fetchOkxCoins } from './venues/okx';

const HOT = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'SUI', 'LTC'];

export async function coins(quote: string, fresh: boolean): Promise<CoinsResponse> {
  return cached(`coins:${quote}`, CACHE_TTL_MS, fresh, () => load(quote));
}

async function load(quote: string): Promise<CoinsResponse> {
  const errors: Record<Venue, string | null> = { bitget: null, okx: null, binance: null, bybit: null, gate: null };
  const [bitget, okx, binance, bybit, gate] = await Promise.all([
    fetchBitgetCoins().catch((e) => { errors.bitget = clipErr(e); return new Set<string>(); }),
    fetchOkxCoins(quote).catch((e) => { errors.okx = clipErr(e); return new Set<string>(); }),
    fetchBinanceCoins().catch((e) => { errors.binance = clipErr(e); return new Set<string>(); }),
    fetchBybitCoins().catch((e) => { errors.bybit = clipErr(e); return new Set<string>(); }),
    fetchGateCoins(quote).catch((e) => { errors.gate = clipErr(e); return new Set<string>(); }),
  ]);
  const sets = { bitget, okx, binance, bybit, gate };
  const names = new Set<string>([...bitget, ...okx, ...binance, ...bybit, ...gate]);
  const all: CoinRow[] = [...names].sort().map((coin) => ({
    coin,
    bitget: sets.bitget.has(coin),
    okx: sets.okx.has(coin),
    binance: sets.binance.has(coin),
    bybit: sets.bybit.has(coin),
    gate: sets.gate.has(coin),
  }));
  const hot = HOT.filter((c) => names.has(c));
  return { quote, hot, all, errors };
}
