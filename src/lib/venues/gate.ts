import { getJson } from '../http';
import { clipErr, num } from '../num';
import type { Dir, Product, VenueFetch } from '../types';

const PLANS = 'https://api.gateio.ws/api/v4/earn/dual/investment_plan';

type GatePlan = {
  id?: number | string;
  type?: string;
  invest_currency?: string;
  exercise_currency?: string;
  exercise_price?: number | string;
  delivery_time?: number | string;
  status?: string;
  apy_display?: string;
  min_amount?: string;
};

let coinCache: { at: number; coins: Set<string> } | null = null;

function expMs(v: number): number {
  return v > 1e12 ? v : v * 1000;
}

function mapPlans(list: GatePlan[], base: string, quote: string, dir: Dir, now: number): Product[] {
  const want = dir === 'buy' ? 'put' : 'call';
  const invest = dir === 'buy' ? quote : base;
  const out: Product[] = [];
  for (const p of list) {
    if ((p.status || '').toUpperCase() !== 'ONGOING') continue;
    if ((p.type || '').toLowerCase() !== want) continue;
    if ((p.exercise_currency || '').toUpperCase() !== base) continue;
    if ((p.invest_currency || '').toUpperCase() !== invest) continue;
    const strike = num(p.exercise_price);
    const rawExp = num(p.delivery_time);
    const apr = num(p.apy_display);
    if (strike == null || rawExp == null || apr == null) continue;
    const expTs = expMs(rawExp);
    if (expTs <= now) continue;
    out.push({
      strike,
      expTs,
      apr,
      periodYield: null,
      min: num(p.min_amount),
      max: null,
      id: String(p.id ?? ''),
    });
  }
  return out;
}

export async function fetchGateProducts(base: string, quote: string, dir: Dir): Promise<VenueFetch> {
  try {
    const type = dir === 'buy' ? 'put' : 'call';
    const url = `${PLANS}?coin=${encodeURIComponent(base)}&type=${type}&quote_currency=${encodeURIComponent(quote)}`;
    const list = await getJson<GatePlan[]>(url);
    const products = mapPlans(Array.isArray(list) ? list : [], base, quote, dir, Date.now());
    return {
      products,
      status: {
        ok: true,
        mode: 'public',
        keysLoaded: false,
        count: products.length,
        error: null,
        modeReason: '公开接口 /earn/dual/investment_plan，不需要密钥',
      },
    };
  } catch (e) {
    return {
      products: [],
      status: {
        ok: false,
        mode: 'public',
        keysLoaded: false,
        count: 0,
        error: clipErr(e),
        modeReason: 'Gate 双币是公开接口，失败不是缺密钥',
      },
    };
  }
}

export async function fetchGateCoins(quote: string): Promise<Set<string>> {
  if (coinCache && Date.now() - coinCache.at < 10 * 60_000) return coinCache.coins;
  const list = await getJson<GatePlan[]>(`${PLANS}?quote_currency=${encodeURIComponent(quote)}`, {}, 25_000);
  const coins = new Set<string>();
  for (const p of Array.isArray(list) ? list : []) {
    const coin = (p.exercise_currency || '').toUpperCase();
    if (coin && coin !== quote) coins.add(coin);
  }
  coinCache = { at: Date.now(), coins };
  return coins;
}
