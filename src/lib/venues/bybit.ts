import { getJson } from '../http';
import { clipErr, num } from '../num';
import type { Dir, Product, VenueFetch } from '../types';

const HOSTS = ['https://api.bybit.com', 'https://api.bytick.com'];

type BybitProduct = {
  productId?: string;
  baseCoin?: string;
  quoteCoin?: string;
  status?: string;
  duration?: string;
  settlementTime?: string;
  expectReceiveAt?: string;
  minPurchaseQuoteAmount?: string;
  minPurchaseBaseAmount?: string;
};

// 不带 duration 时，Bybit 往往只回最短的一档（页面上就像只有 1 小时）。
const DURATIONS = ['', '8h', '1d', '2d', '3d', '4d', '5d', '6d', '7d', '10d', '12d', '14d', '20d', '30d', '60d', '90d', '180d'];

type QuoteLevel = {
  selectPrice?: string;
  apyE8?: string;
  maxInvestmentAmount?: string;
  expiredAt?: string;
};

type Extra = {
  productId?: string;
  buyLowPrice?: QuoteLevel[];
  sellHighPrice?: QuoteLevel[];
};

function blocked(message: string): boolean {
  return /403|拒绝|country|CloudFront|Access Denied/i.test(message);
}

async function getBybit<T>(path: string): Promise<T> {
  let last = 'Bybit 没有响应';
  for (const host of HOSTS) {
    try {
      return await getJson<T>(`${host}${path}`, {}, 8_000);
    } catch (e) {
      last = clipErr(e);
      if (!blocked(last)) throw e;
    }
  }
  throw new Error('Bybit 公开接口从这个网络被地区限制拦住了，不是缺密钥');
}

function aprFromE8(raw: string | undefined): number | null {
  const n = num(raw);
  if (n == null) return null;
  return n / 1e8;
}

async function mapExtra(product: BybitProduct, dir: Dir, now: number): Promise<Product[]> {
  const id = product.productId;
  if (!id) return [];
  const body = await getBybit<{ retCode?: number; retMsg?: string; result?: { list?: Extra[] } }>(
    `/v5/earn/advance/product-extra-info?category=DualAssets&productId=${encodeURIComponent(id)}`,
  );
  if (body.retCode && body.retCode !== 0) throw new Error(body.retMsg || `Bybit code ${body.retCode}`);
  const extra = body.result?.list?.[0];
  const levels = dir === 'buy' ? extra?.buyLowPrice : extra?.sellHighPrice;
  const min = num(dir === 'buy' ? product.minPurchaseQuoteAmount : product.minPurchaseBaseAmount);
  // expiredAt 是这条报价的有效期，通常只有几十分钟，不是产品结算日。
  const expTs = num(product.settlementTime) ?? num(product.expectReceiveAt);
  const out: Product[] = [];
  for (const level of levels || []) {
    const strike = num(level.selectPrice);
    const apr = aprFromE8(level.apyE8);
    if (strike == null || apr == null || expTs == null || expTs <= now) continue;
    out.push({
      strike,
      expTs,
      apr,
      periodYield: null,
      min,
      max: num(level.maxInvestmentAmount),
      id: `${id}:${strike}`,
    });
  }
  return out;
}

async function pooled<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const i = cursor;
      cursor += 1;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

async function listDuration(base: string, duration: string): Promise<BybitProduct[]> {
  const q = new URLSearchParams({ category: 'DualAssets', coin: base });
  if (duration) q.set('duration', duration);
  const body = await getBybit<{ retCode?: number; retMsg?: string; result?: { list?: BybitProduct[] } }>(
    `/v5/earn/advance/product?${q.toString()}`,
  );
  if (body.retCode && body.retCode !== 0) return [];
  return body.result?.list || [];
}

export async function fetchBybitProducts(base: string, quote: string, dir: Dir): Promise<VenueFetch> {
  try {
    const lists = await pooled(DURATIONS, 6, async (duration) => {
      try {
        return await listDuration(base, duration);
      } catch (e) {
        if (!duration || blocked(clipErr(e))) throw e;
        return [];
      }
    });
    const byId = new Map<string, BybitProduct>();
    for (const list of lists) {
      for (const p of list) {
        if (!p.productId || p.status !== 'Available') continue;
        if ((p.quoteCoin || '').toUpperCase() !== quote || (p.baseCoin || '').toUpperCase() !== base) continue;
        byId.set(p.productId, p);
      }
    }
    const products = [...byId.values()];
    const now = Date.now();
    const groups = await pooled(products, 6, (p) => mapExtra(p, dir, now));
    return {
      products: groups.flat(),
      status: {
        ok: true,
        mode: 'public',
        keysLoaded: false,
        count: groups.reduce((n, g) => n + g.length, 0),
        error: null,
        modeReason: '公开接口按 8h 到 180d 逐个期限取产品，再用 settlementTime 对齐。expiredAt 只是报价有效期，不能当到期日。',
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
        modeReason: 'Bybit 双币公开接口不需要密钥。403 或地区限制是网络被拦，不是要加 Key。',
      },
    };
  }
}

export async function fetchBybitCoins(): Promise<Set<string>> {
  const body = await getBybit<{ retCode?: number; retMsg?: string; result?: { list?: BybitProduct[] } }>(
    '/v5/earn/advance/product?category=DualAssets',
  );
  if (body.retCode && body.retCode !== 0) throw new Error(body.retMsg || `Bybit code ${body.retCode}`);
  const coins = new Set<string>();
  for (const p of body.result?.list || []) {
    if ((p.quoteCoin || '').toUpperCase() === 'USDT' && p.baseCoin) coins.add(p.baseCoin.toUpperCase());
  }
  return coins;
}
