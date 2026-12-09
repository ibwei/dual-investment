import { CACHE_TTL_MS, cached } from './cache';
import { mergeRows } from './merge';
import type { CompareResponse, Dir, Venue } from './types';
import { fetchBinanceProducts } from './venues/binance';
import { fetchBitgetProducts } from './venues/bitget';
import { fetchBybitProducts } from './venues/bybit';
import { fetchGateProducts } from './venues/gate';
import { fetchOkxProducts } from './venues/okx';
import { fetchSpots, refPrice } from './venues/spot';

export async function compare(base: string, quote: string, dir: Dir, fresh: boolean): Promise<CompareResponse> {
  const key = `compare:${base}:${quote}:${dir}`;
  return cached(key, CACHE_TTL_MS, fresh, () => load(base, quote, dir));
}

async function load(base: string, quote: string, dir: Dir): Promise<CompareResponse> {
  const [bitget, okx, binance, bybit, gate, spots] = await Promise.all([
    fetchBitgetProducts(base, quote, dir),
    fetchOkxProducts(base, quote, dir),
    fetchBinanceProducts(base, quote, dir),
    fetchBybitProducts(base, quote, dir),
    fetchGateProducts(base, quote, dir),
    fetchSpots(base, quote),
  ]);
  const fetched = { bitget, okx, binance, bybit, gate };
  const ref = refPrice(spots);
  const rows = mergeRows({
    bitget: bitget.products,
    okx: okx.products,
    binance: binance.products,
    bybit: bybit.products,
    gate: gate.products,
  }, ref);
  const counts = {
    bitget: bitget.products.length,
    okx: okx.products.length,
    binance: binance.products.length,
    bybit: bybit.products.length,
    gate: gate.products.length,
    matched: rows.filter((r) => r.matched).length,
    matchedAll: rows.filter((r) => r.matchedAll).length,
  };
  const errors = {
    bitget: fetched.bitget.status.error,
    okx: fetched.okx.status.error,
    binance: fetched.binance.status.error,
    bybit: fetched.bybit.status.error,
    gate: fetched.gate.status.error,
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
      bybit: spots.bybit,
      gate: spots.gate,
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
      bybit: bybit.status,
      gate: gate.status,
      cacheTtlMs: CACHE_TTL_MS,
      serverTime: fetchedAt,
    },
  };
}
