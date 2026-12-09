import { getJson } from '../http';
import { clipErr, num } from '../num';
import type { Dir, Product, VenueFetch } from '../types';

const HOSTS = ['https://api.bybit.com', 'https://api.bytick.com'];

type BybitProduct = {
  productId?: string;
  baseCoin?: string;
  quoteCoin?: string;
  status?: string;
  settlementTime?: string;
  minPurchaseQuoteAmount?: string;
  minPurchaseBaseAmount?: string;
};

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
  const fallbackExp = num(product.settlementTime);
  const out: Product[] = [];
  for (const level of levels || []) {
    const strike = num(level.selectPrice);
    const apr = aprFromE8(level.apyE8);
    const expTs = num(level.expiredAt) ?? fallbackExp;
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

export async function fetchBybitProducts(base: string, quote: string, dir: Dir): Promise<VenueFetch> {
  try {
    const body = await getBybit<{ retCode?: number; retMsg?: string; result?: { list?: BybitProduct[] } }>(
      `/v5/earn/advance/product?category=DualAssets&coin=${encodeURIComponent(base)}`,
    );
    if (body.retCode && body.retCode !== 0) throw new Error(body.retMsg || `Bybit code ${body.retCode}`);
    const products = (body.result?.list || []).filter((p) => p.status === 'Available' && (p.quoteCoin || '').toUpperCase() === quote && (p.baseCoin || '').toUpperCase() === base);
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
        modeReason: '公开接口 /v5/earn/advance/product 和 product-extra-info，不需要密钥',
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
