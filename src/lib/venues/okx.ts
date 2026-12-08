import crypto from 'crypto';
import { getJson } from '../http';
import { clipErr, num } from '../num';
import type { Dir, Product, VenueFetch } from '../types';

const PUBLIC = 'https://www.okx.com/priapi/v2/sfp/dcd/products';
const PAIRS = 'https://www.okx.com/priapi/v2/sfp/dcd/currency-pair';

type OkxProduct = {
  annualYield?: string;
  annualYieldPercentage?: string;
  absYield?: string;
  strike?: string;
  currency?: string;
  expiryTime?: number;
  settlementTime?: number;
  ndBrokerProductId?: string;
  id?: number | string;
  status?: number;
  type?: string;
};

type OkxPair = {
  currency: string;
  currencyId: number;
  altCurrency: string;
  altCurrencyId: number;
  dcdOptionType: string;
};

let pairCache: { at: number; pairs: OkxPair[] } | null = null;

async function loadPairs(): Promise<OkxPair[]> {
  if (pairCache && Date.now() - pairCache.at < 60_000) return pairCache.pairs;
  const body = await getJson<{ data?: { currencyPairs?: { currencyPairs?: { currency?: string; currencyId?: number; altCurrency?: string; altCurrencyId?: number; dcdOptionType?: string }[] }[] } }>(PAIRS);
  const pairs: OkxPair[] = [];
  for (const g of body.data?.currencyPairs || []) {
    for (const p of g.currencyPairs || []) {
      if (!p.currency || !p.altCurrency || p.currencyId == null || p.altCurrencyId == null) continue;
      pairs.push({
        currency: p.currency.toUpperCase(),
        currencyId: p.currencyId,
        altCurrency: p.altCurrency.toUpperCase(),
        altCurrencyId: p.altCurrencyId,
        dcdOptionType: (p.dcdOptionType || '').toUpperCase(),
      });
    }
  }
  pairCache = { at: Date.now(), pairs };
  return pairs;
}

function keys() {
  const key = process.env.OKX_API_KEY || '';
  const secret = process.env.OKX_API_SECRET || '';
  const passphrase = process.env.OKX_API_PASSPHRASE || '';
  return { key, secret, passphrase, loaded: Boolean(key && secret && passphrase) };
}

function mapProducts(list: OkxProduct[], now: number, base?: string): Product[] {
  const out: Product[] = [];
  for (const p of list) {
    if (base && p.currency && p.currency.toUpperCase() !== base) continue;
    const strike = num(p.strike);
    const expTs = num(p.settlementTime) ?? num(p.expiryTime);
    let apr = num(p.annualYield);
    if (apr == null) {
      const pct = num(p.annualYieldPercentage);
      if (pct != null) apr = pct / 100;
    }
    if (strike == null || expTs == null || apr == null) continue;
    if (expTs <= now) continue;
    if (p.status != null && p.status !== 1) continue;
    out.push({
      strike,
      expTs,
      apr,
      periodYield: num(p.absYield),
      min: null,
      max: null,
      id: String(p.ndBrokerProductId || p.id || `${strike}`),
    });
  }
  return out;
}

async function fetchPublic(base: string, quote: string, dir: Dir, now: number): Promise<Product[]> {
  const opt = dir === 'buy' ? 'PUT' : 'CALL';
  // baseCcy 会被接口忽略，一直返回 BTC。要用币对接口里的 currencyId。
  const pair = (await loadPairs()).find((p) => p.currency === base && p.altCurrency === quote && p.dcdOptionType === opt);
  if (!pair) return [];
  const url = `${PUBLIC}?t=${Date.now()}&currencyId=${pair.currencyId}&altCurrencyId=${pair.altCurrencyId}&dcdOptionType=${opt}`;
  const body = await getJson<{ code?: number | string; data?: { products?: OkxProduct[] } | OkxProduct[]; msg?: string }>(url);
  if (body.code != null && String(body.code) !== '0') {
    throw new Error(body.msg || `OKX code ${body.code}`);
  }
  const data = body.data;
  const list = Array.isArray(data) ? data : data?.products || [];
  return mapProducts(list, now, base);
}

async function fetchSigned(base: string, quote: string, dir: Dir, now: number): Promise<Product[]> {
  const { key, secret, passphrase } = keys();
  const optType = dir === 'buy' ? 'P' : 'C';
  const path = `/api/v5/finance/sfp/dcd/products?baseCcy=${base}&quoteCcy=${quote}&optType=${optType}`;
  const ts = new Date().toISOString();
  const sign = crypto.createHmac('sha256', secret).update(ts + 'GET' + path).digest('base64');
  const body = await getJson<{ code?: string; msg?: string; data?: OkxProduct[] }>(`https://www.okx.com${path}`, {
    'OK-ACCESS-KEY': key,
    'OK-ACCESS-SIGN': sign,
    'OK-ACCESS-TIMESTAMP': ts,
    'OK-ACCESS-PASSPHRASE': passphrase,
  });
  if (body.code && body.code !== '0') throw new Error(body.msg || `OKX code ${body.code}`);
  return mapProducts(body.data || [], now);
}

export async function fetchOkxProducts(base: string, quote: string, dir: Dir): Promise<VenueFetch> {
  const loaded = keys().loaded;
  const now = Date.now();
  try {
    const products = await fetchPublic(base, quote, dir, now);
    return {
      products,
      status: {
        ok: true,
        mode: 'public',
        keysLoaded: loaded,
        count: products.length,
        error: null,
        modeReason: '公开网页接口 priapi/v2/sfp/dcd/products',
      },
    };
  } catch (publicErr) {
    if (!loaded) {
      return {
        products: [],
        status: {
          ok: false,
          mode: 'public',
          keysLoaded: false,
          count: 0,
          error: clipErr(publicErr),
          modeReason: '公开接口失败，且没有配置 OKX 密钥',
        },
      };
    }
    try {
      const products = await fetchSigned(base, quote, dir, now);
      return {
        products,
        status: {
          ok: true,
          mode: 'signed',
          keysLoaded: true,
          count: products.length,
          error: null,
          modeReason: `公开接口失败（${clipErr(publicErr)}），已改用签名接口`,
        },
      };
    } catch (signedErr) {
      return {
        products: [],
        status: {
          ok: false,
          mode: 'signed',
          keysLoaded: true,
          count: 0,
          error: clipErr(signedErr),
          modeReason: '公开接口和签名接口都失败了',
        },
      };
    }
  }
}

export async function fetchOkxCoins(quote: string): Promise<Set<string>> {
  const set = new Set<string>();
  for (const p of await loadPairs()) {
    if (p.altCurrency === quote) set.add(p.currency);
  }
  return set;
}
