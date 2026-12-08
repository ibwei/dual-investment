import { CACHE_TTL_MS, cached } from './cache';
import { mergeRows } from './merge';
import type { CompareResponse, Dir, Venue } from './types';
import { fetchBinanceProducts } from './venues/binance';
import { fetchBitgetProducts } from './venues/bitget';
import { fetchOkxProducts } from './venues/okx';
import { fetchSpots, refPrice } from './venues/spot';

export async function compare(base: string, quote: string, dir: Dir, fresh: boolean): Promise<CompareResponse> {
  const key = `compare:${base}:${quote}:${dir}`;
  return cached(key, CACHE_TTL_MS, fresh, () => load(base, quote, dir));
}

async function load(base: string, quote: string, dir: Dir): Promise<CompareResponse> {
  const [bitget, okx, binance, spots] = await Promise.all([
    fetchBitgetProducts(base, quote, dir),
    fetchOkxProducts(base, quote, dir),
    fetchBinanceProducts(base, quote, dir),
    fetchSpots(base, quote),
  ]);
  const ref = refPrice(spots);
  const rows = mergeRows({
    bitget: bitget.products,
    okx: okx.products,
    binance: binance.products,
  }, ref);
  const counts = {
    bitget: bitget.products.length,
    okx: okx.products.length,
    binance: binance.products.length,
    matched: rows.filter((r) => r.matched).length,
    matchedAll: rows.filter((r) => r.matchedAll).length,
  };
  const errors = {
    bitget: bitget.status.error,
    okx: okx.status.error,
    binance: binance.status.error,
  } satisfies Record<Venue, string | null>;
  const fetchedAt = Date.now();
  return {
    base,
    quote,
    dir,
    spot: {
      bitget: spots.bitget,
      okx: spots.okx,
      binance: spots.binance,
      ref,
      sod: spots.sod,
    },
    rows,
    counts,
    errors,
    fetchedAt,
    status: {
      bitget: bitget.status,
      okx: okx.status,
      binance: binance.status,
      cacheTtlMs: CACHE_TTL_MS,
      serverTime: fetchedAt,
    },
  };
}
