import { getJson } from '../http';
import { num } from '../num';

export type Spots = {
  bitget: number | null;
  okx: number | null;
  binance: number | null;
  sod: number | null;
};

async function okx(base: string, quote: string): Promise<{ px: number | null; sod: number | null }> {
  try {
    const body = await getJson<{ data?: { last?: string; sodUtc8?: string }[] }>(
      `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(`${base}-${quote}`)}`,
    );
    const row = body.data?.[0];
    return { px: num(row?.last), sod: num(row?.sodUtc8) };
  } catch {
    return { px: null, sod: null };
  }
}

async function bitget(base: string, quote: string): Promise<number | null> {
  try {
    const body = await getJson<{ data?: { lastPr?: string }[] }>(
      `https://api.bitget.com/api/v2/spot/market/tickers?symbol=${encodeURIComponent(`${base}${quote}`)}`,
    );
    return num(body.data?.[0]?.lastPr);
  } catch {
    return null;
  }
}

async function binance(base: string, quote: string): Promise<number | null> {
  try {
    const body = await getJson<{ price?: string }>(
      `https://data-api.binance.vision/api/v3/ticker/price?symbol=${encodeURIComponent(`${base}${quote}`)}`,
    );
    return num(body.price);
  } catch {
    return null;
  }
}

export async function fetchSpots(base: string, quote: string): Promise<Spots> {
  const [o, b, n] = await Promise.all([okx(base, quote), bitget(base, quote), binance(base, quote)]);
  return { okx: o.px, sod: o.sod, bitget: b, binance: n };
}

export function refPrice(s: Spots): number | null {
  const xs = [s.bitget, s.okx, s.binance].filter((v): v is number => v != null && v > 0);
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
