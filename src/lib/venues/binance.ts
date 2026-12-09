import crypto from 'crypto';
import { getJson } from '../http';
import { clipErr, num } from '../num';
import type { Dir, Product, VenueFetch } from '../types';

// www.binance.com 走 CloudFront，Cloudflare Worker 的出口会被 WAF 回 403。
// www.binance.info 是币安自己的备用域名，同一条 bapi，前面是 Cloudflare，Worker 呼得出去。
const WEB_HOSTS = ['https://www.binance.info', 'https://www.binance.com'];
const LIST_PATH = '/bapi/earn/v5/friendly/pos/dc/project/list';
const OVERVIEW_PATH = '/bapi/earn/v1/friendly/pos/dc/underlying/overview?isMatchUserAsset=false&uiMode=PRO_MODE';
const SAPI_HOSTS = ['https://api.binance.com', 'https://api1.binance.com', 'https://api2.binance.com', 'https://api3.binance.com'];

function headersFor(host: string) {
  return {
    clienttype: 'web',
    lang: 'zh-CN',
    origin: host,
    referer: `${host}/zh-CN/dual-investment`,
    'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
  };
}

function proxy() {
  const url = (process.env.BINANCE_PROXY_URL || '').replace(/\/$/, '');
  if (!url) return null;
  return { url, token: process.env.BINANCE_PROXY_TOKEN || '' };
}

function requestHeaders(host: string, throughProxy: boolean) {
  if (!throughProxy) return headersFor(host);
  const token = proxy()?.token || '';
  return token ? { 'x-proxy-token': token } : {};
}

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

async function fetchPublicFrom(host: string, base: string, quote: string, dir: Dir, throughProxy = false): Promise<Product[]> {
  const projectType = dir === 'buy' ? 'DOWN' : 'UP';
  const investmentAsset = dir === 'buy' ? quote : base;
  const targetAsset = dir === 'buy' ? base : quote;
  const now = Date.now();
  const all: BnItem[] = [];
  let total = Infinity;
  for (let page = 1; page <= 8 && all.length < total; page++) {
    const url = `${host}${LIST_PATH}?investmentAsset=${encodeURIComponent(investmentAsset)}&targetAsset=${encodeURIComponent(targetAsset)}&projectType=${projectType}&sortType=APY_DESC&pageIndex=${page}&pageSize=200`;
    const body = await getJson<{ code?: string; message?: string; data?: { total?: number | string; list?: BnItem[] } | null }>(url, requestHeaders(host, throughProxy));
    if (body.code && body.code !== '000000') throw new Error(body.message || `Binance code ${body.code}`);
    const data = body.data;
    if (!data?.list) break;
    total = num(data.total) ?? data.list.length;
    all.push(...data.list);
    if (data.list.length < 200) break;
  }
  return mapWeb(all, now);
}

async function fetchPublic(base: string, quote: string, dir: Dir): Promise<Product[]> {
  const relay = proxy();
  const errors: string[] = [];
  if (relay) {
    try {
      return await fetchPublicFrom(relay.url, base, quote, dir, true);
    } catch (e) {
      errors.push(`proxy ${clipErr(e)}`);
    }
  }
  for (const host of WEB_HOSTS) {
    try {
      return await fetchPublicFrom(host, base, quote, dir);
    } catch (e) {
      errors.push(`${host.replace('https://', '')} ${clipErr(e)}`);
    }
  }
  throw new Error(errors.join('；') || '币安网页接口没有响应');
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
    let body: { total?: number; list?: BnItem[]; code?: number; msg?: string } | null = null;
    let last = '签名接口没有响应';
    for (const host of SAPI_HOSTS) {
      try {
        body = await getJson(`${host}/sapi/v1/dci/product/list?${params.toString()}`, { 'X-MBX-APIKEY': key });
        break;
      } catch (e) {
        last = clipErr(e);
      }
    }
    if (!body) throw new Error(last);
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
        modeReason: proxy()
          ? '经自有服务器转发币安公开网页接口。请求不从 Cloudflare 出口直接打到币安。'
          : '公开网页接口。www.binance.com 在 Cloudflare 上会被 CloudFront 拦，所以先走币安备用域名 www.binance.info',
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
          modeReason: '币安从 Cloudflare 出口读不到。www.binance.com 和 www.binance.info 的公开接口都会 403；api.binance.com 的签名接口即使有密钥也会 451 地区限制。加密钥解决不了，也不要把密钥发到对话或写成明文变量。',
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
          error: `网页接口 ${clipErr(publicErr)}；签名接口 ${clipErr(signedErr)}`,
          modeReason: '密钥已经在用。api.binance.com 对 Cloudflare 出口返回 451 地区限制，网页接口若再失败，这一家就没有报价。',
        },
      };
    }
  }
}

export async function fetchBinanceCoins(): Promise<Set<string>> {
  let last: unknown = new Error('币安币种列表没有响应');
  const hosts: { host: string; throughProxy: boolean }[] = [];
  const relay = proxy();
  if (relay) hosts.push({ host: relay.url, throughProxy: true });
  for (const host of WEB_HOSTS) hosts.push({ host, throughProxy: false });
  for (const { host, throughProxy } of hosts) {
    try {
      const body = await getJson<{ code?: string; data?: { list?: { asset?: string }[] } }>(`${host}${OVERVIEW_PATH}`, requestHeaders(host, throughProxy));
      if (body.code && body.code !== '000000') throw new Error(`Binance code ${body.code}`);
      const set = new Set<string>();
      for (const row of body.data?.list || []) {
        if (row.asset) set.add(row.asset.toUpperCase());
      }
      return set;
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
