import crypto from 'crypto';
import { getJson } from '../http';
import { clipErr, num } from '../num';
import type { Dir, Product, VenueFetch } from '../types';

const LIST = 'https://www.binance.com/bapi/earn/v5/friendly/pos/dc/project/list';
const OVERVIEW = 'https://www.binance.com/bapi/earn/v1/friendly/pos/dc/underlying/overview?isMatchUserAsset=false&uiMode=PRO_MODE';
const SAPI = 'https://api.binance.com/sapi/v1/dci/product/list';

const HEADERS = { clienttype: 'web', lang: 'en' };

type BnItem = {
  id?: string | number;
  strikePrice?: string;
  settleTime?: string | number;
  apr?: string;
  duration?: string | number;
  canPurchase?: boolean;
  minDepositAmount?: string;
  maxDepositAmount?: string;
  investmentAsset?: string;
  targetAsset?: string;
};

function keys() {
  const key = process.env.BINANCE_API_KEY || '';
  const secret = process.env.BINANCE_API_SECRET || '';
  return { key, secret, loaded: Boolean(key && secret) };
}

function mapWeb(list: BnItem[], now: number): Product[] {
  const out: Product[] = [];
  for (const p of list) {
    if (p.canPurchase === false) continue;
    const strike = num(p.strikePrice);
    const expTs = num(p.settleTime);
    const apr = num(p.apr);
    if (strike == null || expTs == null || apr == null) continue;
    if (expTs <= now) continue;
    const duration = num(p.duration);
    out.push({
      strike,
      expTs,
      apr,
      periodYield: duration != null ? apr * duration / 365 : null,
      min: num(p.minDepositAmount),
      max: num(p.maxDepositAmount),
      id: String(p.id ?? ''),
    });
  }
  return out;
}

async function fetchPublic(base: string, quote: string, dir: Dir): Promise<Product[]> {
  const projectType = dir === 'buy' ? 'DOWN' : 'UP';
  const investmentAsset = dir === 'buy' ? quote : base;
  const targetAsset = dir === 'buy' ? base : quote;
  const now = Date.now();
  const all: BnItem[] = [];
  let total = Infinity;
  for (let page = 1; page <= 8 && all.length < total; page++) {
    const url = `${LIST}?investmentAsset=${encodeURIComponent(investmentAsset)}&targetAsset=${encodeURIComponent(targetAsset)}&projectType=${projectType}&sortType=APY_DESC&pageIndex=${page}&pageSize=200`;
    const body = await getJson<{ code?: string; message?: string; data?: { total?: number | string; list?: BnItem[] } | null }>(url, HEADERS);
    if (body.code && body.code !== '000000') throw new Error(body.message || `Binance code ${body.code}`);
    const data = body.data;
    if (!data?.list) break;
    total = num(data.total) ?? data.list.length;
    all.push(...data.list);
    if (data.list.length < 200) break;
  }
  return mapWeb(all, now);
}

async function fetchSigned(base: string, quote: string, dir: Dir): Promise<Product[]> {
  const { key, secret } = keys();
  const optionType = dir === 'buy' ? 'PUT' : 'CALL';
  const exercisedCoin = dir === 'buy' ? base : quote;
  const investCoin = dir === 'buy' ? quote : base;
  const now = Date.now();
  const all: Product[] = [];
  for (let page = 1; page <= 8; page++) {
    const params = new URLSearchParams({
      optionType,
      exercisedCoin,
      investCoin,
      pageSize: '100',
      pageIndex: String(page),
      recvWindow: '5000',
      timestamp: String(Date.now()),
    });
    const sig = crypto.createHmac('sha256', secret).update(params.toString()).digest('hex');
    params.set('signature', sig);
    const body = await getJson<{ total?: number; list?: BnItem[]; code?: number; msg?: string }>(`${SAPI}?${params.toString()}`, {
      'X-MBX-APIKEY': key,
    });
    if (body.code && body.msg) throw new Error(body.msg);
    const list = body.list || [];
    all.push(...mapWeb(list.map((p) => ({ ...p, settleTime: (p as { settleDate?: number }).settleDate ?? p.settleTime, minDepositAmount: p.minDepositAmount ?? (p as { minAmount?: string }).minAmount, maxDepositAmount: p.maxDepositAmount ?? (p as { maxAmount?: string }).maxAmount })), now));
    if (list.length < 100) break;
  }
  return all;
}

export async function fetchBinanceProducts(base: string, quote: string, dir: Dir): Promise<VenueFetch> {
  const loaded = keys().loaded;
  try {
    const products = await fetchPublic(base, quote, dir);
    return {
      products,
      status: {
        ok: true,
        mode: 'public',
        keysLoaded: loaded,
        count: products.length,
        error: null,
        modeReason: '公开网页接口 bapi/earn/v5/friendly/pos/dc/project/list',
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
          modeReason: '公开接口失败，且没有配置 Binance 密钥',
        },
      };
    }
    try {
      const products = await fetchSigned(base, quote, dir);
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
          modeReason: '公开接口和签名接口都失败了。api.binance.com 在部分机房 IP 会返回地区限制。',
        },
      };
    }
  }
}

export async function fetchBinanceCoins(): Promise<Set<string>> {
  const body = await getJson<{ code?: string; data?: { list?: { asset?: string }[] } }>(OVERVIEW, HEADERS);
  if (body.code && body.code !== '000000') throw new Error(`Binance code ${body.code}`);
  const set = new Set<string>();
  for (const row of body.data?.list || []) {
    if (row.asset) set.add(row.asset.toUpperCase());
  }
  return set;
}
