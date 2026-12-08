import { postJson } from '../http';
import { clipErr, num } from '../num';
import type { Dir, Product, VenueFetch } from '../types';

const TEMPLATE = 'https://www.bitget.com/v1/finance/dualInvest/product/template/list/v2';
const LIST = 'https://www.bitget.com/v1/finance/dualInvest/product/list/v3';

type Template = {
  tokenName?: string;
  currentPrice?: string;
  directionList?: {
    direction?: number;
    tradeTokenName?: string;
    preTokenName?: string;
    productTokenId?: number;
    tradeTokenId?: number;
  }[];
};

type Item = {
  apy?: string;
  targetPrice?: string | number;
  settleDate?: number | string;
  expirationTime?: number | string;
  productSubId?: string;
  productBaseId?: string;
  status?: number;
};

type ListData = {
  pageProduct?: { items?: Item[]; hasNextPage?: boolean; total?: number };
};

async function templates(): Promise<Template[]> {
  const body = await postJson<{ code?: string; msg?: string; data?: Template[] }>(TEMPLATE, {});
  if (body.code && body.code !== '200') throw new Error(body.msg || `Bitget code ${body.code}`);
  return body.data || [];
}

function mapItems(items: Item[], now: number): Product[] {
  const out: Product[] = [];
  for (const p of items) {
    if (p.status != null && p.status !== 2) continue;
    const strike = num(p.targetPrice);
    const expTs = num(p.settleDate) ?? num(p.expirationTime);
    const apy = num(p.apy);
    if (strike == null || expTs == null || apy == null) continue;
    if (expTs <= now) continue;
    out.push({
      strike,
      expTs,
      apr: apy / 100,
      periodYield: null,
      min: null,
      max: null,
      id: String(p.productSubId || p.productBaseId || ''),
    });
  }
  return out;
}

export async function fetchBitgetProducts(base: string, quote: string, dir: Dir): Promise<VenueFetch> {
  try {
    const list = await templates();
    const coin = list.find((t) => (t.tokenName || '').toUpperCase() === base);
    if (!coin) {
      return {
        products: [],
        status: {
          ok: true,
          mode: 'public',
          keysLoaded: false,
          count: 0,
          error: null,
          modeReason: '公开网页接口。这个币 Bitget 双币列表里没有',
        },
      };
    }
    // 低买投入稳定币（tradeToken = USDT），高卖投入标的币（tradeToken = BTC）。
    const wantTrade = dir === 'buy' ? quote : base;
    const chosen = (coin.directionList || []).find((d) => (d.tradeTokenName || '').toUpperCase() === wantTrade);
    if (!chosen || chosen.productTokenId == null || chosen.tradeTokenId == null || chosen.direction == null) {
      return {
        products: [],
        status: {
          ok: true,
          mode: 'public',
          keysLoaded: false,
          count: 0,
          error: null,
          modeReason: '公开网页接口。这个方向 Bitget 没有产品',
        },
      };
    }
    const now = Date.now();
    const items: Item[] = [];
    for (let page = 1; page <= 8; page++) {
      const body = await postJson<{ code?: string; msg?: string; data?: ListData }>(LIST, {
        productTokenId: chosen.productTokenId,
        tradeTokenId: chosen.tradeTokenId,
        direction: chosen.direction,
        pageNum: page,
        pageSize: 500,
        timeRange: null,
        expirationTime: null,
        vipProduct: 0,
      });
      if (body.code && body.code !== '200') throw new Error(body.msg || `Bitget code ${body.code}`);
      const pageItems = body.data?.pageProduct?.items || [];
      items.push(...pageItems);
      if (!body.data?.pageProduct?.hasNextPage || pageItems.length === 0) break;
    }
    const products = mapItems(items, now);
    return {
      products,
      status: {
        ok: true,
        mode: 'public',
        keysLoaded: false,
        count: products.length,
        error: null,
        modeReason: '公开网页接口 /v1/finance/dualInvest/product/list/v3。同一档保留年化更高的一条（含 VIP）',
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
        modeReason: 'Bitget 没有公开的官方双币产品列表 API，这里用的是网页接口',
      },
    };
  }
}

export async function fetchBitgetCoins(): Promise<Set<string>> {
  const list = await templates();
  const set = new Set<string>();
  for (const t of list) {
    if (t.tokenName) set.add(t.tokenName.toUpperCase());
  }
  return set;
}
