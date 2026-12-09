import { getJson } from '../http';
import { num } from '../num';

export type Spots = {
  bitget: number | null;
  okx: number | null;
  binance: number | null;
  bybit: number | null;
  gate: number | null;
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

async function bybit(base: string, quote: string): Promise<number | null> {
  const symbol = `${base}${quote}`;
  for (const host of ['https://api.bybit.com', 'https://api.bytick.com']) {
    try {
      const body = await getJson<{ result?: { list?: { lastPrice?: string }[] } }>(
        `${host}/v5/market/tickers?category=spot&symbol=${encodeURIComponent(symbol)}`,
        {},
        8_000,
      );
      const px = num(body.result?.list?.[0]?.lastPrice);
      if (px != null) return px;
    } catch {
      // 下一个域名
    }
  }
  return null;
}

async function gate(base: string, quote: string): Promise<number | null> {
  try {
    const body = await getJson<{ last?: string }[]>(
      `https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${encodeURIComponent(`${base}_${quote}`)}`,
    );
    return num(body[0]?.last);
  } catch {
    return null;
  }
}

export async function fetchSpots(base: string, quote: string): Promise<Spots> {
  const [o, b, n, y, g] = await Promise.all([okx(base, quote), bitget(base, quote), binance(base, quote), bybit(base, quote), gate(base, quote)]);
  return { okx: o.px, sod: o.sod, bitget: b, binance: n, bybit: y, gate: g };
}

export function refPrice(s: Spots): number | null {
  const xs = [s.bitget, s.okx, s.binance, s.bybit, s.gate].filter((v): v is number => v != null && v > 0);
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
