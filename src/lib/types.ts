export const VENUES = ['bitget', 'okx', 'binance', 'bybit', 'gate'] as const;
export type Venue = (typeof VENUES)[number];
export type Dir = 'buy' | 'sell';

export type Side = {
  /** 年化，小数。0.075 = 7.5% */
  apr: number;
  /** 这一期收益率，小数。没有交易所原值时按 apr × 剩余天数 / 365 */
  periodYield: number;
  min: number | null;
  max: number | null;
  id: string;
};

export type Row = {
  key: string;
  date: string;
  expTs: number;
  strike: number;
  bitget?: Side;
  okx?: Side;
  binance?: Side;
  bybit?: Side;
  gate?: Side;
  days: number;
  dev: number | null;
  /** 至少两家有这一档 */
  matched: boolean;
  /** 接入的每一家都有这一档 */
  matchedAll: boolean;
  /** 最高年化 − 次高年化。只有一家时为 null */
  spread: number | null;
  /** 年化最高的交易所。并列时为 null */
  better: Venue | null;
};

export type VenueStatus = {
  ok: boolean;
  mode: 'public' | 'signed' | 'none';
  keysLoaded: boolean;
  count: number;
  error: string | null;
  modeReason?: string;
};

export type CompareResponse = {
  base: string;
  quote: string;
  dir: Dir;
  spot: {
    bitget: number | null;
    okx: number | null;
    binance: number | null;
    bybit: number | null;
    gate: number | null;
    ref: number | null;
    sod: number | null;
  };
  rows: Row[];
  counts: {
    bitget: number;
    okx: number;
    binance: number;
    bybit: number;
    gate: number;
    matched: number;
    matchedAll: number;
  };
  errors: Record<Venue, string | null>;
  fetchedAt: number;
  status: Record<Venue, VenueStatus> & {
    cacheTtlMs: number;
    serverTime: number;
  };
};

export type CoinRow = {
  coin: string;
  bitget: boolean;
  okx: boolean;
  binance: boolean;
  bybit: boolean;
  gate: boolean;
};

export type CoinsResponse = {
  quote: string;
  hot: string[];
  all: CoinRow[];
  errors: Record<Venue, string | null>;
};

export type Product = {
  strike: number;
  expTs: number;
  apr: number;
  periodYield: number | null;
  min: number | null;
  max: number | null;
  id: string;
};

export type VenueFetch = {
  products: Product[];
  status: VenueStatus;
};
