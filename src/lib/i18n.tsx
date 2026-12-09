'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Dir } from '@/lib/types';

export type Lang = 'zh' | 'en';

const LANG_KEY = 'dual-apr-lang';

const bjTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export type Copy = {
  title: string;
  tagline: string;
  language: string;
  coin: string;
  moreCoins: string;
  searchCoins: string;
  coinCount: (n: number) => string;
  noCoin: string;
  loadingCoins: string;
  side: string;
  buy: string;
  sell: string;
  filter: string;
  all: string;
  onEvery: string;
  refresh: string;
  updated: (time: string) => string;
  loading: string;
  ladder: string;
  expiry: string;
  settlesAt: (date: string) => string;
  showOnChart: string;
  hintThree: string;
  hintTwo: string;
  hintOne: (name: string) => string;
  hintOrder: string;
  loadFail: (err: string) => string;
  noSharedStrike: string;
  noMatch: (base: string, dir: string) => string;
  tryOther: string;
  best: string;
  none: string;
  higherHere: string;
  strike: string;
  lower: string;
  spot: string;
  spotAria: (px: string) => string;
  bestApr: string;
  strikePrice: (px: string) => string;
  comparable: string;
  selectable: string;
  atLeastTwo: (total: number) => string;
  noTwo: string;
  onlyVenue: (name: string) => string;
  today: (chg: string) => string;
  quotesFrom: (names: string) => string;
  noQuote: string;
  loadingQuotes: string;
  emptyStrikes: (base: string, dir: string) => string;
  beijing: string;
  everyStrikes: (n: number) => string;
  totalStrikes: (n: number) => string;
  comparableCount: (n: number) => string;
  higherCount: (name: string, n: number) => string;
  tieCount: (n: number) => string;
  publicMode: string;
  signedMode: string;
  quoteCount: (n: number) => string;
  errorPrefix: string;
  settleNote: string;
  disclaimer: string;
  extended: string;
  friend: string;
  calcTitle: string;
  calcIdle: string;
  calcSub: (base: string, dir: string, date: string, strike: string) => string;
  amount: string;
  amountAria: string;
  calcPrompt: string;
  onlyHere: (name: string) => string;
  sameInterest: string;
  paysMore: (name: string) => string;
  afterExpiry: (left: string) => string;
  interest: string;
  missStrike: string;
  keepBack: (ccy: string) => string;
  hitStrike: string;
  convertTo: (ccy: string) => string;
  subscribe: (name: string) => string;
  pickBefore: string;
  expiresOn: (date: string) => string;
  pickAfter: string;
  ruleSell: (strike: string, quote: string, base: string) => string;
  ruleBuy: (strike: string, base: string, quote: string) => string;
  usdAt: (px: string) => string;
};

const zh: Copy = {
  title: '双币赢年化对比',
  tagline: '把 Bitget、OKX、Binance、Bybit、Gate 的双币赢按到期日和目标价对齐，同一档谁的年化更高，一眼看清。',
  language: '语言',
  coin: '币种',
  moreCoins: '更多币种',
  searchCoins: '搜索币种',
  coinCount: (n) => `共 ${n} 个`,
  noCoin: '没有找到这个币',
  loadingCoins: '币种列表还在加载…',
  side: '方向',
  buy: '低买',
  sell: '高卖',
  filter: '平台筛选',
  all: '全部',
  onEvery: '全部都有',
  refresh: '立即刷新报价',
  updated: (time) => `${time} 更新`,
  loading: '读取中',
  ladder: '年化阶梯',
  expiry: '到期日',
  settlesAt: (date) => `${date} 16:00（北京时间）结算`,
  showOnChart: '图上显示',
  hintThree: '同一档里每家一行，柱子分开。年化高的排在上面。',
  hintTwo: '两家对看：左边是这一档年化更高的一家。',
  hintOne: (name) => `只看 ${name}。`,
  hintOrder: '整列仍按目标价排列。',
  loadFail: (err) => `读取失败：${err}。点右上角再试。`,
  noSharedStrike: '这几家没有同一天、同一个目标价的档位',
  noMatch: (base, dir) => `目前没有符合条件的 ${base} ${dir} 产品`,
  tryOther: '，换个币种、方向或筛选试试。',
  best: '最高',
  none: '暂无',
  higherHere: '这一档更高',
  strike: '目标价',
  lower: '更低',
  spot: '现价',
  spotAria: (px) => `现价 ${px}`,
  bestApr: '最高年化',
  strikePrice: (px) => `目标价 ${px}`,
  comparable: '可对照目标价',
  selectable: '可选目标价',
  atLeastTwo: (total) => `至少两家都有报价 · 这一天共 ${total} 档`,
  noTwo: '这一天没有两家都能对上的档',
  onlyVenue: (name) => `${name} 的目标价`,
  today: (chg) => `今日 ${chg}`,
  quotesFrom: (names) => `${names} 行情`,
  noQuote: '暂无行情',
  loadingQuotes: '正在读取各家的报价…',
  emptyStrikes: (base, dir) => `${base} ${dir}：没有符合条件的目标价`,
  beijing: '（北京时间）',
  everyStrikes: (n) => `每家都能买的目标价 ${n} 个`,
  totalStrikes: (n) => `共 ${n} 个目标价`,
  comparableCount: (n) => `，可对照 ${n} 个`,
  higherCount: (name, n) => `${name} 更高 ${n} 个`,
  tieCount: (n) => `，并列 ${n} 个`,
  publicMode: '（公开接口）',
  signedMode: '（签名接口）',
  quoteCount: (n) => `${n} 条`,
  errorPrefix: '出错：',
  settleNote: '各家都在到期日 16:00（北京时间）结算。年化是交易所给出的 APR，数据仅供参考，以交易所下单页为准。',
  disclaimer: 'Bitget、OKX、Binance、Bybit、Gate 的名称归各自公司所有。本工具独立比价，只跳转到各家申购页，不下单，与它们没有合作关系。',
  extended: '由 zuoye.si 拓展',
  friend: '友链',
  calcTitle: '收益试算',
  calcIdle: '点任意一档查看',
  calcSub: (base, dir, date, strike) => `${base} ${dir} · ${date} 到期 · 目标价 ${strike}`,
  amount: '投入',
  amountAria: '投入数量',
  calcPrompt: '点左边任意一档，看这一档各家这一期能拿多少。',
  onlyHere: (name) => `这个目标价只在 ${name} 能买，这一期利息`,
  sameInterest: '这一期利息一样',
  paysMore: (name) => `选 ${name} 这一期多赚`,
  afterExpiry: (left) => `${left}后到期`,
  interest: '利息',
  missStrike: '没到目标价',
  keepBack: (ccy) => `拿回 ${ccy}`,
  hitStrike: '到了目标价',
  convertTo: (ccy) => `换成 ${ccy}`,
  subscribe: (name) => `去 ${name} 申购`,
  pickBefore: '交易所页面不能直接定位到这一档。打开后选：',
  expiresOn: (date) => `${date} 到期`,
  pickAfter: '。',
  ruleSell: (strike, quote, base) => `到期价格 ≥ ${strike}，本金加利息按目标价卖成 ${quote}；否则拿回 ${base}。`,
  ruleBuy: (strike, base, quote) => `到期价格 ≤ ${strike}，本金加利息按目标价买成 ${base}；否则拿回 ${quote}。`,
  usdAt: (px) => `美元按现价 ${px} 折算。`,
};

const en: Copy = {
  title: 'Dual APR Compare',
  tagline: 'Line up Bitget, OKX, Binance, Bybit, and Gate dual-investment quotes by expiry and strike, so the higher APR on the same strike is obvious.',
  language: 'Language',
  coin: 'Coin',
  moreCoins: 'More coins',
  searchCoins: 'Search coins',
  coinCount: (n) => `${n} coins`,
  noCoin: 'No match',
  loadingCoins: 'Loading coins…',
  side: 'Side',
  buy: 'Buy low',
  sell: 'Sell high',
  filter: 'Venues',
  all: 'All',
  onEvery: 'On every venue',
  refresh: 'Refresh quotes',
  updated: (time) => `Updated ${time}`,
  loading: 'Loading',
  ladder: 'APR ladder',
  expiry: 'Expiry',
  settlesAt: (date) => `Settles ${date} at 16:00 Beijing time`,
  showOnChart: 'Shown',
  hintThree: 'Each venue gets its own row, with space between the bars. Highest APR on top.',
  hintTwo: 'Two venues face each other: the higher APR is on the left.',
  hintOne: (name) => `${name} only.`,
  hintOrder: 'The column stays ordered by strike.',
  loadFail: (err) => `Could not load: ${err}. Use refresh and try again.`,
  noSharedStrike: 'These venues share no strike on the same day',
  noMatch: (base, dir) => `No matching ${base} ${dir} products right now`,
  tryOther: '. Try another coin, side, or filter.',
  best: 'Best',
  none: 'None',
  higherHere: 'Higher',
  strike: 'Strike',
  lower: 'Lower',
  spot: 'Spot',
  spotAria: (px) => `Spot ${px}`,
  bestApr: 'Best APR',
  strikePrice: (px) => `Strike ${px}`,
  comparable: 'Comparable strikes',
  selectable: 'Strikes',
  atLeastTwo: (total) => `Quoted by at least two venues · ${total} strikes this day`,
  noTwo: 'No strike quoted by two venues this day',
  onlyVenue: (name) => `${name} strikes`,
  today: (chg) => `Today ${chg}`,
  quotesFrom: (names) => `${names} prices`,
  noQuote: 'No spot price',
  loadingQuotes: 'Loading quotes…',
  emptyStrikes: (base, dir) => `${base} ${dir}: no matching strikes`,
  beijing: '(Beijing time)',
  everyStrikes: (n) => `${n} strikes on every venue`,
  totalStrikes: (n) => `${n} strikes`,
  comparableCount: (n) => `, ${n} comparable`,
  higherCount: (name, n) => `${name} higher on ${n}`,
  tieCount: (n) => `, ${n} ties`,
  publicMode: ' (public)',
  signedMode: ' (signed)',
  quoteCount: (n) => `${n}`,
  errorPrefix: 'Error: ',
  settleNote: 'Every venue settles at 16:00 Beijing time on the expiry date. APR is the exchange figure, for reference only. The order page is what counts.',
  disclaimer: 'Bitget, OKX, Binance, Bybit, and Gate names belong to their companies. This tool only compares quotes and links to their subscribe pages. It does not place orders and is not affiliated with them.',
  extended: 'Extended from zuoye.si',
  friend: 'Friend link',
  calcTitle: 'Estimate',
  calcIdle: 'Select a strike',
  calcSub: (base, dir, date, strike) => `${base} ${dir} · expires ${date} · strike ${strike}`,
  amount: 'Amount',
  amountAria: 'Amount',
  calcPrompt: 'Select a strike on the left to see what each venue pays this term.',
  onlyHere: (name) => `Only ${name} offers this strike. Interest this term`,
  sameInterest: 'Interest is the same this term',
  paysMore: (name) => `${name} pays more this term`,
  afterExpiry: (left) => `Expires in ${left}`,
  interest: 'Interest',
  missStrike: 'Strike missed',
  keepBack: (ccy) => `Keep ${ccy}`,
  hitStrike: 'Strike hit',
  convertTo: (ccy) => `Convert to ${ccy}`,
  subscribe: (name) => `Open ${name}`,
  pickBefore: 'The exchange page cannot open this exact strike. After it opens, choose ',
  expiresOn: (date) => `expires ${date}`,
  pickAfter: '.',
  ruleSell: (strike, quote, base) => `If the expiry price is ≥ ${strike}, principal plus interest is sold into ${quote} at the strike; otherwise you keep ${base}. `,
  ruleBuy: (strike, base, quote) => `If the expiry price is ≤ ${strike}, principal plus interest buys ${base} at the strike; otherwise you keep ${quote}. `,
  usdAt: (px) => `USD uses spot ${px}.`,
};

const COPY: Record<Lang, Copy> = { zh, en };

const KNOWN: [string, string][] = [
  ['HTTP 403 对方拒绝了这次请求', 'HTTP 403 The remote side refused this request'],
  ['Bybit 公开接口从这个网络被地区限制拦住了，不是缺密钥', 'Bybit’s public API is geo-blocked on this network. A key would not help.'],
  ['币种参数不合法', 'Invalid coin'],
  ['dir 只能是 buy 或 sell', 'dir must be buy or sell'],
  ['quote 不合法', 'Invalid quote'],
  ['读取失败', 'Could not load'],
];

export function trError(lang: Lang, msg: string) {
  if (lang === 'zh') return msg;
  return KNOWN.reduce((out, [from, to]) => out.replaceAll(from, to), msg);
}

export function dirName(d: Dir, lang: Lang) {
  return d === 'sell' ? COPY[lang].sell : COPY[lang].buy;
}

export function leftDays(days: number, lang: Lang) {
  if (days < 1) {
    const h = Math.max(1, Math.round(days * 24));
    return lang === 'zh' ? `${h} 小时` : `${h}h`;
  }
  const n = days.toFixed(days < 10 ? 1 : 0);
  return lang === 'zh' ? `${n} 天` : `${n}d`;
}

export function expLabel(ts: number, lang: Lang) {
  const p = Object.fromEntries(bjTime.formatToParts(ts).map((x) => [x.type, x.value]));
  return lang === 'zh'
    ? `${p.month}月${p.day}日 ${p.hour}:${p.minute} 到期`
    : `Expires ${p.month}/${p.day} ${p.hour}:${p.minute}`;
}

export function leftLabel(ts: number, now: number, lang: Lang) {
  const m = Math.max(0, Math.floor((ts - now) / 60000));
  if (m <= 0) return lang === 'zh' ? '即将结算' : 'Settling soon';
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (lang === 'en') {
    if (d) return `${d}d ${h}h left`;
    if (h) return `${h}h ${mm}m left`;
    return `${mm}m left`;
  }
  return `还剩 ${d ? `${d} 天 ${h} 小时` : h ? `${h} 小时 ${mm} 分` : `${mm} 分`}`;
}

type Ctx = { lang: Lang; setLang: (lang: Lang) => void; t: Copy };

const I18n = createContext<Ctx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('zh');

  useEffect(() => {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'zh') setLangState(saved);
  }, []);

  const setLang = (next: Lang) => {
    setLangState(next);
    localStorage.setItem(LANG_KEY, next);
  };

  const t = COPY[lang];

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = t.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.tagline);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', t.title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', t.tagline);
  }, [lang, t.title, t.tagline]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, t]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18n);
  if (!ctx) throw new Error('useI18n outside provider');
  return ctx;
}
