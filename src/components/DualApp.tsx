'use client';

import { dirName, expLabel, leftDays, leftLabel, trError, useI18n } from '@/lib/i18n';
import type { CoinRow, CompareResponse, Dir, Row, Side, Venue } from '@/lib/types';
import { VENUES } from '@/lib/types';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

const QUOTE = 'USDT';
const AUTO_MS = 10_000;
const LINKS: Record<Venue, { name: string; url: string }> = {
  bitget: { name: 'Bitget', url: 'https://www.bitget.com/zh-CN/finance/dual-investment' },
  okx: { name: 'OKX', url: 'https://www.okx.com/zh-hans/earn/dual' },
  binance: { name: 'Binance', url: 'https://www.binance.com/zh-CN/dual-investment' },
  bybit: { name: 'Bybit', url: 'https://www.bybit.com/zh-MY/earn/dual-asset' },
  gate: { name: 'Gate', url: 'https://www.gate.com/zh/dual-currency-investment' },
};
const MARK: Record<Venue, string> = { bitget: 'B', okx: 'X', binance: '◆', bybit: 'Y', gate: 'G' };
const STORE_KEY = 'dual-apr-venues-v2';

const pct = (v: number | null | undefined, d = 1) =>
  v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(d)}%`;

const spct = (v: number | null | undefined) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  return `${sign}${Math.abs(v * 100).toFixed(1)}%`;
};

function price(v: number | null | undefined) {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const d = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 3 : a >= 0.01 ? 4 : 6;
  return v.toLocaleString('en-US', { maximumFractionDigits: d });
}

function fmtAmt(v: number | null | undefined, ccy: string) {
  if (v == null || !Number.isFinite(v)) return '—';
  const stable = ccy === QUOTE;
  return `${v.toLocaleString('en-US', {
    minimumFractionDigits: stable ? 2 : 0,
    maximumFractionDigits: stable ? 2 : 6,
  })} ${ccy}`;
}

const usd = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? '—' : `$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function clock(ts: number) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function Mark({ v }: { v: Venue }) {
  const letter = MARK[v];
  return (
    <span className={`di-ex ${v}`}>
      <span className={`di-logo ${v}`} aria-hidden="true">{letter}</span>
      {LINKS[v].name}
    </span>
  );
}

function present(row: Row, venues: Venue[]) {
  return venues.filter((v) => row[v]);
}

function preferredDate(list: { date: string; days: number }[], current: string | null) {
  if (current && list.some((d) => d.date === current)) return current;
  if (!list.length) return null;
  // 跳过只有 Bybit 的 1 小时档，默认贴近 24 小时。
  const eligible = list.filter((d) => d.days >= 0.6);
  const pool = eligible.length ? eligible : list;
  return pool.reduce((best, d) => (Math.abs(d.days - 1) < Math.abs(best.days - 1) ? d : best)).date;
}

function ranked(row: Row, venues: Venue[]) {
  return present(row, venues)
    .map((v) => ({ v, side: row[v] as Side }))
    .sort((a, b) => b.side.apr - a.side.apr || VENUES.indexOf(a.v) - VENUES.indexOf(b.v));
}

function readVenues(): Venue[] {
  if (typeof window === 'undefined') return [...VENUES];
  try {
    const raw = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null') as unknown;
    if (!Array.isArray(raw)) return [...VENUES];
    const picked = VENUES.filter((v) => raw.includes(v));
    return picked.length ? picked : [...VENUES];
  } catch {
    return [...VENUES];
  }
}

export function DualApp() {
  const { lang, setLang, t } = useI18n();
  const [base, setBase] = useState('BTC');
  const [dir, setDir] = useState<Dir>('buy');
  const [pf, setPf] = useState<'all' | 'all3' | Venue>('all');
  const [date, setDate] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [data, setData] = useState<CompareResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [hot, setHot] = useState<string[]>(['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'SUI', 'LTC']);
  const [allCoins, setAllCoins] = useState<CoinRow[]>([]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreQ, setMoreQ] = useState('');
  const [venues, setVenues] = useState<Venue[]>([...VENUES]);
  const [amt, setAmt] = useState('1000');
  const edited = useRef(false);
  const req = useRef(0);
  const moreRef = useRef<HTMLDivElement>(null);
  const ctx = useRef({ base, dir, loading, loadedAt });
  ctx.current = { base, dir, loading, loadedAt };

  const load = useCallback(async (fresh = false, auto = false) => {
    const id = ++req.current;
    const { base: b, dir: d } = ctx.current;
    setLoading(true);
    if (!auto) setErr(null);
    try {
      const r = await fetch(`/api/compare?base=${b}&quote=${QUOTE}&dir=${d}${fresh ? '&fresh=1' : ''}`, { cache: 'no-store' });
      const body = await r.json() as { error?: string };
      if (id !== req.current) return;
      if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
      setData(body as CompareResponse);
      setErr(null);
      setLoadedAt(Date.now());
    } catch (e) {
      if (id !== req.current) return;
      if (auto && ctx.current.loadedAt) return;
      setErr(e instanceof Error ? e.message : '读取失败'); // translated at render
    } finally {
      if (id === req.current) setLoading(false);
    }
  }, []);

  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    setVenues(readVenues());
    fetch(`/api/coins?quote=${QUOTE}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((raw) => {
        const c = raw as { hot?: string[]; all?: CoinRow[] };
        if (c.hot?.length) setHot(c.hot);
        if (c.all) setAllCoins(c.all);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void load(false, false);
  }, [base, dir, load]);

  useEffect(() => {
    setCounting(false);
    const id = requestAnimationFrame(() => setCounting(true));
    return () => cancelAnimationFrame(id);
  }, [loadedAt]);

  useEffect(() => {
    const t = setInterval(() => {
      const stamp = Date.now();
      setNow(stamp);
      const c = ctx.current;
      if (document.hidden || c.loading || !c.loadedAt) return;
      if (stamp - c.loadedAt >= AUTO_MS) void loadRef.current(false, true);
    }, 500);
    const onVis = () => {
      const c = ctx.current;
      if (!document.hidden && c.loadedAt && !c.loading && Date.now() - c.loadedAt >= AUTO_MS) void loadRef.current(false, true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    edited.current = false;
  }, [base, dir]);

  useEffect(() => {
    if (edited.current) return;
    if (dir === 'sell') {
      const ref = data?.spot.ref;
      const n = ref ? 1000 / ref : 0.01;
      setAmt(String(Number(n >= 1 ? n.toPrecision(3) : n.toPrecision(2))));
    } else {
      setAmt('1000');
    }
  }, [dir, base, data?.spot.ref]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (moreOpen && moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  function toggleVenue(v: Venue) {
    setVenues((prev) => {
      const has = prev.includes(v);
      if (has && prev.length === 1) return prev;
      const next = has ? prev.filter((x) => x !== v) : VENUES.filter((x) => prev.includes(x) || x === v);
      sessionStorage.setItem(STORE_KEY, JSON.stringify(next));
      return next;
    });
  }

  const filtered = useMemo(() => {
    const rows = data?.rows || [];
    return rows.filter((r) => {
      if (pf === 'all') return true;
      if (pf === 'all3') return r.matchedAll;
      return Boolean(r[pf]);
    });
  }, [data, pf]);

  const dateList = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      if (!present(r, venues).length) continue;
      map.set(r.date, Math.min(map.get(r.date) ?? r.days, r.days));
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, days]) => ({ date: d, days }));
  }, [filtered, venues]);

  const activeDate = preferredDate(dateList, date);

  const dayRows = useMemo(() => {
    const rows = filtered.filter((r) => r.date === activeDate && present(r, venues).length);
    const sell = data?.dir === 'sell';
    return rows.sort((a, b) => (sell ? a.strike - b.strike : b.strike - a.strike));
  }, [filtered, activeDate, venues, data?.dir]);

  const activeSel = dayRows.some((r) => r.key === sel)
    ? sel
    : (dayRows.reduce<Row | null>((m, r) => (!m || Math.abs(r.dev ?? 9) < Math.abs(m.dev ?? 9) ? r : m), null)?.key ?? null);

  const ref = data?.spot.ref ?? null;
  const maxApr = Math.max(0.0001, ...dayRows.flatMap((r) => ranked(r, venues).map((x) => x.side.apr)));
  const top = dayRows
    .flatMap((r) => ranked(r, venues).map((x) => ({ key: r.key, v: x.v, apr: x.side.apr })))
    .reduce<{ key: string; v: Venue; apr: number } | null>((m, x) => (!m || x.apr > m.apr ? x : m), null);

  const layout = venues.length >= 3 ? 'three' : venues.length === 2 ? 'two' : 'one';
  const secs = loadedAt ? Math.max(0, Math.ceil((AUTO_MS - (now - loadedAt)) / 1000)) : 0;
  const sell = data?.dir === 'sell';
  const spotAt = !ref ? -1 : (() => {
    const i = dayRows.findIndex((r) => (sell ? r.strike >= ref : r.strike <= ref));
    return i === -1 ? dayRows.length : i;
  })();

  const coinButtons = hot.includes(base) ? hot : [...hot, base];
  const moreList = allCoins.filter((c) => !moreQ || c.coin.toLowerCase().includes(moreQ.trim().toLowerCase()));

  function where(c: CoinRow) {
    const names = VENUES.filter((v) => c[v]).map((v) => LINKS[v].name);
    if (names.length === VENUES.length) return t.all;
    return names.join(' · ') || '—';
  }

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <div className="brand-row">
            <h1>{t.title}</h1>
            <div className="lang-switch" role="group" aria-label={t.language}>
              <button type="button" aria-pressed={lang === 'zh'} onClick={() => setLang('zh')}>中文</button>
              <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
            </div>
          </div>
          <p>{t.tagline}</p>
        </div>
      </header>

      <main className="di">
        <div className="di-bar">
          <div className="di-seg" id="coins" role="group" aria-label={t.coin}>
            {coinButtons.map((c) => (
              <button key={c} type="button" aria-pressed={c === base} onClick={() => { setDate(null); setSel(null); setBase(c); }}>{c}</button>
            ))}
          </div>
          <div className="di-more" ref={moreRef}>
            <button type="button" className="di-more-btn" aria-expanded={moreOpen} onClick={() => { setMoreOpen((v) => !v); setMoreQ(''); }}>
              {t.moreCoins}
              <span aria-hidden="true">▾</span>
            </button>
            {moreOpen && (
              <div className="di-more-panel">
                <div className="di-more-head">
                  <input
                    value={moreQ}
                    onChange={(e) => setMoreQ(e.target.value)}
                    placeholder={t.searchCoins}
                    aria-label={t.searchCoins}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && moreList[0]) {
                        setDate(null); setSel(null); setBase(moreList[0].coin); setMoreOpen(false);
                      }
                    }}
                  />
                  <span className="di-more-count">{allCoins.length ? t.coinCount(allCoins.length) : ''}</span>
                </div>
                <div className="di-more-list">
                  {moreList.length ? moreList.map((c) => (
                    <button
                      key={c.coin}
                      type="button"
                      aria-pressed={c.coin === base}
                      onClick={() => { setDate(null); setSel(null); setBase(c.coin); setMoreOpen(false); }}
                    >
                      <b>{c.coin}</b>
                      <span>{where(c)}</span>
                    </button>
                  )) : <p className="di-more-empty">{allCoins.length ? t.noCoin : t.loadingCoins}</p>}
                </div>
              </div>
            )}
          </div>

          <div className="di-seg" role="group" aria-label={t.side}>
            <button type="button" aria-pressed={dir === 'buy'} onClick={() => { setDate(null); setSel(null); setDir('buy'); }}>{t.buy}</button>
            <button type="button" aria-pressed={dir === 'sell'} onClick={() => { setDate(null); setSel(null); setDir('sell'); }}>{t.sell}</button>
          </div>
          <div className="di-seg" role="group" aria-label={t.filter}>
            <button type="button" aria-pressed={pf === 'all'} onClick={() => setPf('all')}>{t.all}</button>
            <button type="button" aria-pressed={pf === 'all3'} onClick={() => setPf('all3')}>{t.onEvery}</button>
            {VENUES.map((v) => (
              <button key={v} type="button" className="di-pf" aria-pressed={pf === v} onClick={() => setPf(v)}>
                <span className={`di-logo ${v}`} aria-hidden="true">{MARK[v]}</span>
                {LINKS[v].name}
              </button>
            ))}
          </div>
          <div className="di-bar-end">
            <span className="di-updated">{data ? t.updated(clock(data.fetchedAt)) : t.loading}</span>
            <button
              type="button"
              className={`di-icon-btn${counting && !loading ? ' is-counting' : ''}${loading ? ' is-loading' : ''}`}
              onClick={() => void load(true, false)}
              aria-label={t.refresh}
            >
              <svg className="di-ring" viewBox="0 0 36 36" aria-hidden="true">
                <circle cx="18" cy="18" r="16" pathLength="100" />
              </svg>
              <span className="di-count">{!loading && secs > 0 ? secs : ''}</span>
              <span className="di-refresh-ico" aria-hidden="true">↻</span>
            </button>
          </div>
        </div>

        <div className="di-layout">
          <section className="di-chain" aria-label={t.ladder}>
            <div className="di-chain-top">
              <Kpis rows={dayRows} venues={venues} data={data} activeDate={activeDate} />
              <Verdict rows={dayRows} venues={venues} data={data} pf={pf} now={now} />
              <div className="di-dates" role="tablist" aria-label={t.expiry}>
                {dateList.map((d) => (
                  <button
                    key={d.date}
                    type="button"
                    role="tab"
                    aria-selected={d.date === activeDate}
                    onClick={() => { setDate(d.date); setSel(null); }}
                    title={t.settlesAt(d.date)}
                  >
                    <b>{d.date.slice(5)}</b>
                    <span>{leftDays(d.days, lang)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="di-chart-tools">
              <fieldset className="di-checks">
                <legend>{t.showOnChart}</legend>
                {VENUES.map((v) => (
                  <label key={v} className={`di-check ${v}`}>
                    <input
                      type="checkbox"
                      checked={venues.includes(v)}
                      onChange={() => toggleVenue(v)}
                    />
                    <Mark v={v} />
                  </label>
                ))}
              </fieldset>
              <p className="di-chart-hint">
                {layout === 'three' && t.hintThree}
                {layout === 'two' && t.hintTwo}
                {layout === 'one' && t.hintOne(LINKS[venues[0]].name)}
                {' '}{t.hintOrder}
              </p>
            </div>

            {!data && !err && <ul className="di-ladder">{Array.from({ length: 8 }, (_, i) => <li key={i} className="di-skel" />)}</ul>}
            {err && !data && <p className="di-empty">{t.loadFail(trError(lang, err))}</p>}
            {data && !dayRows.length && (
              <p className="di-empty">
                {pf === 'all3' ? t.noSharedStrike : t.noMatch(data.base, dirName(data.dir, lang))}
                {t.tryOther}
              </p>
            )}

            {!!dayRows.length && layout === 'three' && (
              <ul className="di-ladder" data-layout="three">
                {dayRows.map((r, i) => {
                  const order = ranked(r, venues);
                  const selected = r.key === activeSel;
                  return (
                    <li key={r.key}>
                      {i === spotAt && ref && <Spot refPx={ref} />}
                      <div className={`di-row3${selected ? ' is-sel' : ''}`} onClick={() => setSel(r.key)}>
                        <button type="button" className="di-strike" aria-pressed={selected}>
                          <b>{price(r.strike)}</b>
                          <span>{spct(r.dev)}</span>
                        </button>
                        <div className="di-hpack">
                          {order.map((x, idx) => {
                            const isTop = top?.key === r.key && top.v === x.v;
                            const w = Math.max(2, (x.side.apr / maxApr) * 100);
                            return (
                              <div key={x.v} className="di-hrow">
                                <div className={`di-hlabel ${x.v}${idx > 0 ? ' is-dim' : ''}`}>
                                  <span className="di-hname"><Mark v={x.v} /></span>
                                  <span className="di-hapr num">{pct(x.side.apr)}{isTop && <em className={`di-top ${x.v}`}>{t.best}</em>}</span>
                                </div>
                                <span className={`di-htrack ${x.v}${idx > 0 ? ' is-dim' : ''}`}>
                                  <span className="di-hfill" style={{ width: `${w}%` }} />
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </li>
                  );
                })}
                {spotAt === dayRows.length && ref && <li key="spot"><Spot refPx={ref} /></li>}
              </ul>
            )}

            {!!dayRows.length && layout !== 'three' && (
              <ul className="di-ladder" data-layout={layout}>
                <li className={`di-ladder-head cols-${layout}`}>
                  {layout === 'two' ? <span>{t.higherHere}</span> : <span><Mark v={venues[0]} /></span>}
                  <span>{t.strike}</span>
                  {layout === 'two' && <span>{t.lower}</span>}
                </li>
                {dayRows.map((r, i) => {
                  const order = ranked(r, venues);
                  const selected = r.key === activeSel;
                  const higher = order[0];
                  const lower = layout === 'two' ? order[1] : undefined;
                  return (
                    <li key={r.key}>
                      {i === spotAt && ref && <Spot refPx={ref} />}
                      <div className={`di-row2 cols-${layout}${selected ? ' is-sel' : ''}`} onClick={() => setSel(r.key)}>
                        <SideBar
                          cell={higher}
                          maxApr={maxApr}
                          right={false}
                          isTop={!!higher && top?.key === r.key && top.v === higher.v}
                        />
                        <button type="button" className="di-strike" aria-pressed={selected} onClick={() => setSel(r.key)}>
                          <b>{price(r.strike)}</b>
                          <span>{spct(r.dev)}</span>
                        </button>
                        {layout === 'two' && (
                          <SideBar
                            cell={lower}
                            maxApr={maxApr}
                            right
                            isTop={!!lower && top?.key === r.key && top.v === lower.v}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
                {spotAt === dayRows.length && ref && <li key="spot"><Spot refPx={ref} /></li>}
              </ul>
            )}
            {data && <Foot data={data} />}
          </section>

          <Calc
            data={data}
            row={dayRows.find((r) => r.key === activeSel) || null}
            amt={amt}
            onAmt={(v) => { edited.current = true; setAmt(v); }}
          />
        </div>
      </main>
    </div>
  );
}

function Spot({ refPx }: { refPx: number }) {
  const { t } = useI18n();
  const px = price(refPx);
  return (
    <div className="di-spot" aria-label={t.spotAria(px)}>
      <span>{t.spot} <b className="num">{px}</b></span>
    </div>
  );
}

function SideBar({
  cell, maxApr, right, isTop,
}: {
  cell?: { v: Venue; side: Side };
  maxApr: number;
  right: boolean;
  isTop: boolean;
}) {
  const { t } = useI18n();
  if (!cell) {
    return <span className={`di-side${right ? ' r' : ''} none`}><span className="di-none">{t.none}</span></span>;
  }
  const w = Math.max(2, (cell.side.apr / maxApr) * 86);
  return (
    <div className={`di-side ${cell.v}${right ? ' r' : ''}${right ? '' : ' win'}`}>
      <span className="di-track">
        <span className="di-rail"><span className="di-fill" style={{ width: `${w}%` }} /></span>
        <span className="di-apr num">
          <span className="di-apr-name">{LINKS[cell.v].name}</span>
          {pct(cell.side.apr)}
          {isTop && <em className={`di-top ${cell.v}`}>{t.best}</em>}
        </span>
      </span>
    </div>
  );
}

function Kpis({ rows, venues, data, activeDate }: { rows: Row[]; venues: Venue[]; data: CompareResponse | null; activeDate: string | null }) {
  const { t } = useI18n();
  if (!data || !rows.length) return <div className="di-kpis" />;
  const best = rows
    .flatMap((r) => ranked(r, venues).map((x) => ({ r, v: x.v, apr: x.side.apr })))
    .reduce<{ r: Row; v: Venue; apr: number } | null>((m, x) => (!m || x.apr > m.apr ? x : m), null);
  const comparable = rows.filter((r) => present(r, venues).length >= 2).length;
  const total = (data.rows.filter((r) => r.date === activeDate).length);
  const s = data.spot;
  const chg = s.ref && s.sod ? s.ref / s.sod - 1 : null;
  const spotNames = VENUES.filter((v) => s[v] != null).map((v) => LINKS[v].name);
  return (
    <dl className="di-kpis">
      <div className="di-kpi">
        <dt>{t.bestApr}</dt>
        <dd>
          <span className="di-kpi-v num">{pct(best?.apr ?? null)}</span>
          <span className="di-kpi-sub">{best && <Mark v={best.v} />}{t.strikePrice(price(best?.r.strike))}</span>
        </dd>
      </div>
      <div className="di-kpi">
        <dt>{venues.length > 1 ? t.comparable : t.selectable}</dt>
        <dd>
          <span className="di-kpi-v num">
            {venues.length > 1 ? <>{comparable}<span className="di-vs-sep">/</span><span className="di-kpi-of">{rows.length}</span></> : rows.length}
          </span>
          <span className="di-kpi-sub">
            {venues.length > 1
              ? (comparable ? t.atLeastTwo(total) : t.noTwo)
              : t.onlyVenue(LINKS[venues[0]].name)}
          </span>
        </dd>
      </div>
      <div className="di-kpi">
        <dt>{t.spot}</dt>
        <dd>
          <span className="di-kpi-v num">{price(s.ref)}</span>
          <span className="di-kpi-sub">{chg != null ? t.today(spct(chg)) : spotNames.length ? t.quotesFrom(spotNames.join(' / ')) : t.noQuote}</span>
        </dd>
      </div>
    </dl>
  );
}

function Verdict({ rows, venues, data, pf, now }: { rows: Row[]; venues: Venue[]; data: CompareResponse | null; pf: string; now: number }) {
  const { lang, t } = useI18n();
  if (!data) return <p className="di-verdict-line">{t.loadingQuotes}</p>;
  if (!rows.length) return <p className="di-verdict-line">{t.emptyStrikes(data.base, dirName(data.dir, lang))}</p>;
  const expTs = Math.min(...rows.map((r) => r.expTs));
  const n = (v: number) => <b className="num">{v}</b>;
  const comparable = rows.filter((r) => present(r, venues).length >= 2);
  const wins = Object.fromEntries(VENUES.map((v) => [v, comparable.filter((r) => ranked(r, venues)[0]?.v === v && (ranked(r, venues)[1] ? ranked(r, venues)[0].side.apr > ranked(r, venues)[1].side.apr : false)).length])) as Record<Venue, number>;
  const ties = comparable.length - VENUES.reduce((s, v) => s + wins[v], 0);
  const shown = VENUES.filter((v) => venues.includes(v));
  return (
    <p className="di-verdict-line">
      <span className="di-exp"><b>{expLabel(expTs, lang)}</b> {t.beijing} · {leftLabel(expTs, now, lang)}</span>
      <span className="di-v2">
        {pf === 'all3'
          ? (lang === 'zh' ? <>每家都能买的目标价 {n(rows.length)} 个</> : <>{n(rows.length)} strikes on every venue</>)
          : (lang === 'zh'
            ? <>共 {n(rows.length)} 个目标价{venues.length > 1 && <>，可对照 {n(comparable.length)} 个</>}</>
            : <>{n(rows.length)} strikes{venues.length > 1 && <>, {n(comparable.length)} comparable</>}</>)}
        {comparable.length > 0 && venues.length > 1 && (
          <>
            {lang === 'zh' ? '：' : ': '}
            {shown.map((v, i) => (
              <span key={v}>{i ? (lang === 'zh' ? '，' : ', ') : ''}{lang === 'zh' ? <>{LINKS[v].name} 更高 {n(wins[v])} 个</> : <>{LINKS[v].name} higher on {n(wins[v])}</>}</span>
            ))}
            {ties ? (lang === 'zh' ? <>，并列 {n(ties)} 个</> : <>, {n(ties)} ties</>) : null}
          </>
        )}
      </span>
    </p>
  );
}

function Foot({ data }: { data: CompareResponse }) {
  const { lang, t } = useI18n();
  const dot = (ok: boolean) => <span className={`di-dot ${ok ? 'ok' : 'err'}`} />;
  const mode = (m: string) => (m === 'public' ? t.publicMode : m === 'signed' ? t.signedMode : '');
  return (
    <p className="di-foot">
      {VENUES.map((v) => (
        <span key={v}>{dot(data.status[v].ok)}{LINKS[v].name} {t.quoteCount(data.counts[v])}{mode(data.status[v].mode)}　</span>
      ))}
      {(VENUES.map((v) => data.errors[v]).filter(Boolean) as string[]).map((e) => <span key={e}>{t.errorPrefix}{trError(lang, e)}　</span>)}
      <br />
      {t.settleNote}
      <br />
      {t.disclaimer}
      <br />
      <a className="di-friend" href="https://zuoye.si/" target="_blank" rel="noopener noreferrer">
        {t.extended}
        <span className="di-friend-tag">{t.friend}</span>
      </a>
    </p>
  );
}

function Calc({ data, row, amt, onAmt }: { data: CompareResponse | null; row: Row | null; amt: string; onAmt: (v: string) => void }) {
  const { lang, t } = useI18n();
  const sell = data?.dir === 'sell';
  const ccy = !data ? QUOTE : sell ? data.base : QUOTE;
  const other = !data ? 'BTC' : sell ? QUOTE : data.base;
  const ref = data?.spot.ref || null;
  const a = Number(amt) || 0;
  const toUsd = (v: number, c: string) => (c === QUOTE ? v : ref ? v * ref : null);

  let body: ReactNode = <p className="di-note">{t.calcPrompt}</p>;
  if (data && row) {
    const have = VENUES.filter((v) => row[v]);
    const calcs = Object.fromEntries(have.map((v) => {
      const interest = a * row[v]!.apr * row.days / 365;
      const keep = a + interest;
      const ex = sell ? keep * row.strike : keep / row.strike;
      return [v, { interest, keep, ex }];
    })) as Record<Venue, { interest: number; keep: number; ex: number }>;
    const ordered = [...have].sort((x, y) => calcs[y].interest - calcs[x].interest);
    const best = ordered[0];
    const second = ordered[1];
    const gap = best && second ? toUsd(calcs[best].interest - calcs[second].interest, ccy) : null;
    const same = gap == null || Math.abs(gap) < 0.005;
    const winApr = Math.max(...have.map((v) => row[v]!.apr));
    body = (
      <>
        <div className="di-gain">
          <div className="di-gain-k">
            {have.length < 2 ? t.onlyHere(LINKS[have[0]].name) : same ? t.sameInterest : t.paysMore(LINKS[best].name)}
          </div>
          <div className="di-gain-v num">
            {have.length < 2 || same ? usd(toUsd(calcs[best].interest, ccy)) : usd(gap)}
            <small>{t.afterExpiry(leftDays(row.days, lang))}</small>
          </div>
        </div>
        <div className="di-scenarios">
          {ordered.map((v) => (
            <div key={v} className={`di-scenario${row[v]!.apr === winApr && have.length > 1 ? ' is-win' : ''}`}>
              <div className="di-scenario-h">
                <Mark v={v} />
                <b className="num">{pct(row[v]!.apr, 2)}</b>
              </div>
              <dl>
                <div><dt>{t.interest}</dt><dd className="num">{fmtAmt(calcs[v].interest, ccy)}<small>{usd(toUsd(calcs[v].interest, ccy))}</small></dd></div>
                <div><dt>{t.missStrike}<small>{t.keepBack(ccy)}</small></dt><dd className="num">{fmtAmt(calcs[v].keep, ccy)}</dd></div>
                <div><dt>{t.hitStrike}<small>{t.convertTo(other)}</small></dt><dd className="num">{fmtAmt(calcs[v].ex, other)}</dd></div>
              </dl>
            </div>
          ))}
        </div>
        <div className="di-go">
          {have.map((v) => (
            <a key={v} className={`di-go-btn ${v}`} href={LINKS[v].url} target="_blank" rel="noopener noreferrer">
              <span className={`di-logo ${v}`} aria-hidden="true">{MARK[v]}</span>
              {t.subscribe(LINKS[v].name)}
            </a>
          ))}
        </div>
        <p className="di-note">{t.pickBefore}<b>{data.base}/{QUOTE}</b> · {dirName(data.dir, lang)} · {t.expiresOn(row.date.slice(5))} · {t.strike} <b className="num">{price(row.strike)}</b>{t.pickAfter}</p>
        <p className="di-note">
          {sell ? t.ruleSell(price(row.strike), QUOTE, data.base) : t.ruleBuy(price(row.strike), data.base, QUOTE)}
          {t.usdAt(price(ref))}
        </p>
      </>
    );
  }

  return (
    <aside className="di-calc" id="calc">
      <h2>{t.calcTitle}</h2>
      <p className="di-calc-sub">{data && row ? t.calcSub(data.base, dirName(data.dir, lang), row.date.slice(5), price(row.strike)) : t.calcIdle}</p>
      <label className="di-field">
        {t.amount}
        <span className="di-input">
          <input
            inputMode="decimal"
            aria-label={t.amountAria}
            value={amt}
            onChange={(e) => onAmt(e.target.value.replace(/[^\d.]/g, ''))}
          />
          <span>{ccy}</span>
        </span>
      </label>
      {body}
    </aside>
  );
}
