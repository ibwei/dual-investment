import { shanghaiDate, strikeKey } from './num';
import type { Dir, Product, Row, Side, Venue, VenueFetch } from './types';
import { VENUES } from './types';

type Bucket = {
  date: string;
  expTs: number;
  strike: number;
  sides: Partial<Record<Venue, Side>>;
};

function daysBetween(expTs: number, now: number): number {
  return Math.max(0, (expTs - now) / 86_400_000);
}

function toSide(p: Product, days: number): Side {
  return {
    apr: p.apr,
    periodYield: p.periodYield ?? p.apr * days / 365,
    min: p.min,
    max: p.max,
    id: p.id,
  };
}

/**
 * 把三家报价按「北京时间到期日 + 目标价」对齐。
 *
 * matched：至少两家有这一档。
 * matchedAll：三家都有。
 * better：年化严格最高的那一家；并列则为 null。
 * spread：最高年化 − 次高年化（≥ 0）。只有一家时为 null。
 * 同一家、同一档有多条时保留年化更高的那条。
 */
export function mergeRows(input: Record<Venue, Product[]>, ref: number | null, now = Date.now()): Row[] {
  const buckets = new Map<string, Bucket>();

  for (const venue of VENUES) {
    for (const p of input[venue]) {
      if (!Number.isFinite(p.strike) || p.strike <= 0) continue;
      if (!Number.isFinite(p.expTs) || p.expTs <= 0) continue;
      if (!Number.isFinite(p.apr) || p.apr < 0) continue;
      const date = shanghaiDate(p.expTs);
      const key = `${date}|${strikeKey(p.strike)}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { date, expTs: p.expTs, strike: p.strike, sides: {} };
        buckets.set(key, bucket);
      }
      bucket.expTs = Math.min(bucket.expTs, p.expTs);
      const days = daysBetween(p.expTs, now);
      const side = toSide(p, days);
      const prev = bucket.sides[venue];
      if (!prev || side.apr > prev.apr) bucket.sides[venue] = side;
    }
  }

  const rows: Row[] = [];
  for (const [key, b] of buckets) {
    const days = daysBetween(b.expTs, now);
    const present = VENUES.filter((v) => b.sides[v]);
    const aprs = present.map((v) => ({ v, apr: b.sides[v]!.apr })).sort((a, c) => c.apr - a.apr);
    const best = aprs[0];
    const second = aprs[1];
    const tied = best && second ? best.apr === second.apr : false;
    const row: Row = {
      key,
      date: b.date,
      expTs: b.expTs,
      strike: b.strike,
      days,
      dev: ref && ref > 0 ? b.strike / ref - 1 : null,
      matched: present.length >= 2,
      matchedAll: present.length === 3,
      spread: second ? best.apr - second.apr : null,
      better: best && !tied ? best.v : null,
    };
    if (b.sides.bitget) row.bitget = b.sides.bitget;
    if (b.sides.okx) row.okx = b.sides.okx;
    if (b.sides.binance) row.binance = b.sides.binance;
    rows.push(row);
  }

  rows.sort((a, b) => (a.date === b.date ? a.strike - b.strike : a.date < b.date ? -1 : 1));
  return rows;
}

export function emptyFetch(mode: VenueFetch['status']['mode'], keysLoaded: boolean, error: string | null, reason?: string): VenueFetch {
  return {
    products: [],
    status: { ok: !error, mode, keysLoaded, count: 0, error, modeReason: reason },
  };
}

export function dirOk(v: string): v is Dir {
  return v === 'buy' || v === 'sell';
}
