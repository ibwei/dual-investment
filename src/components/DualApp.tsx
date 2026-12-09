'use client';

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

function leftDays(days: number) {
  if (days < 1) return `${Math.max(1, Math.round(days * 24))} 小时`;
  return `${days.toFixed(days < 10 ? 1 : 0)} 天`;
}

function clock(ts: number) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

const bjTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function expLabel(ts: number) {
  const p = Object.fromEntries(bjTime.formatToParts(ts).map((x) => [x.type, x.value]));
  return `${p.month}月${p.day}日 ${p.hour}:${p.minute} 到期`;
}

function leftLabel(ts: number, now: number) {
  const m = Math.max(0, Math.floor((ts - now) / 60000));
  if (m <= 0) return '即将结算';
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  return `还剩 ${d ? `${d} 天 ${h} 小时` : h ? `${h} 小时 ${mm} 分` : `${mm} 分`}`;
}

const dirName = (d: Dir) => (d === 'sell' ? '高卖' : '低买');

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
      setErr(e instanceof Error ? e.message : '读取失败');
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
    if (names.length === VENUES.length) return '全部';
    return names.join(' · ') || '—';
  }

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">引</span>
          <div>
            <h1>双币引导</h1>
            <p>把 Bitget、OKX、Binance、Bybit、Gate 的双币赢按到期日和目标价对齐，同一档谁的年化更高，一眼看清。</p>
          </div>
        </div>
      </header>

      <main className="di">
        <div className="di-bar">
          <div className="di-seg" id="coins" role="group" aria-label="币种">
            {coinButtons.map((c) => (
              <button key={c} type="button" aria-pressed={c === base} onClick={() => { setDate(null); setSel(null); setBase(c); }}>{c}</button>
            ))}
          </div>
          <div className="di-more" ref={moreRef}>
            <button type="button" className="di-more-btn" aria-expanded={moreOpen} onClick={() => { setMoreOpen((v) => !v); setMoreQ(''); }}>
              更多币种
              <span aria-hidden="true">▾</span>
            </button>
            {moreOpen && (
              <div className="di-more-panel">
                <div className="di-more-head">
                  <input
                    value={moreQ}
                    onChange={(e) => setMoreQ(e.target.value)}
                    placeholder="搜索币种"
                    aria-label="搜索币种"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && moreList[0]) {
                        setDate(null); setSel(null); setBase(moreList[0].coin); setMoreOpen(false);
                      }
                    }}
                  />
                  <span className="di-more-count">{allCoins.length ? `共 ${allCoins.length} 个` : ''}</span>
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
                  )) : <p className="di-more-empty">{allCoins.length ? '没有找到这个币' : '币种列表还在加载…'}</p>}
                </div>
              </div>
            )}
          </div>

          <div className="di-seg" role="group" aria-label="方向">
            <button type="button" aria-pressed={dir === 'buy'} onClick={() => { setDate(null); setSel(null); setDir('buy'); }}>低买</button>
            <button type="button" aria-pressed={dir === 'sell'} onClick={() => { setDate(null); setSel(null); setDir('sell'); }}>高卖</button>
          </div>
          <div className="di-seg" role="group" aria-label="平台筛选">
            <button type="button" aria-pressed={pf === 'all'} onClick={() => setPf('all')}>全部</button>
            <button type="button" aria-pressed={pf === 'all3'} onClick={() => setPf('all3')}>全部都有</button>
            {VENUES.map((v) => (
              <button key={v} type="button" className="di-pf" aria-pressed={pf === v} onClick={() => setPf(v)}>
                <span className={`di-logo ${v}`} aria-hidden="true">{MARK[v]}</span>
                {LINKS[v].name}
              </button>
            ))}
          </div>
          <div className="di-bar-end">
            <span className="di-updated">{data ? `${clock(data.fetchedAt)} 更新` : '读取中'}</span>
            <button
              type="button"
              className={`di-icon-btn${counting && !loading ? ' is-counting' : ''}${loading ? ' is-loading' : ''}`}
              onClick={() => void load(true, false)}
              aria-label="立即刷新报价"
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
          <section className="di-chain" aria-label="年化阶梯">
            <div className="di-chain-top">
              <Kpis rows={dayRows} venues={venues} data={data} activeDate={activeDate} />
              <Verdict rows={dayRows} venues={venues} data={data} pf={pf} now={now} />
              <div className="di-dates" role="tablist" aria-label="到期日">
                {dateList.map((d) => (
                  <button
                    key={d.date}
                    type="button"
                    role="tab"
                    aria-selected={d.date === activeDate}
                    onClick={() => { setDate(d.date); setSel(null); }}
                    title={`${d.date} 16:00（北京时间）结算`}
                  >
                    <b>{d.date.slice(5)}</b>
                    <span>{leftDays(d.days)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="di-chart-tools">
              <fieldset className="di-checks">
                <legend>图上显示</legend>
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
                {layout === 'three' && '同一档的柱子贴在一起，年化高的排在上面。'}
                {layout === 'two' && '两家对看：左边是这一档年化更高的一家。'}
                {layout === 'one' && `只看 ${LINKS[venues[0]].name}。`}
                {' '}整列仍按目标价排列。
              </p>
            </div>

            {!data && !err && <ul className="di-ladder">{Array.from({ length: 8 }, (_, i) => <li key={i} className="di-skel" />)}</ul>}
            {err && !data && <p className="di-empty">读取失败：{err}。点右上角再试。</p>}
            {data && !dayRows.length && (
              <p className="di-empty">
                {pf === 'all3' ? '这几家没有同一天、同一个目标价的档位' : `目前没有符合条件的 ${data.base} ${dirName(data.dir)} 产品`}
                ，换个币种、方向或筛选试试。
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
                          <div className="di-hlabels">
                            {order.map((x, idx) => {
                              const isTop = top?.key === r.key && top.v === x.v;
                              return (
                                <div key={x.v} className={`di-hlabel ${x.v}${idx > 0 ? ' is-dim' : ''}`}>
                                  <span className="di-hname"><Mark v={x.v} /></span>
                                  <span className="di-hapr num">{pct(x.side.apr)}{isTop && <em className={`di-top ${x.v}`}>最高</em>}</span>
                                </div>
                              );
                            })}
                          </div>
                          <div className="di-htracks">
                            {order.map((x, idx) => {
                              const w = Math.max(2, (x.side.apr / maxApr) * 100);
                              return (
                                <span key={x.v} className={`di-htrack ${x.v}${idx > 0 ? ' is-dim' : ''}`}>
                                  <span className="di-hfill" style={{ width: `${w}%` }} />
                                </span>
                              );
                            })}
                          </div>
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
                  {layout === 'two' ? <span>这一档更高</span> : <span><Mark v={venues[0]} /></span>}
                  <span>目标价</span>
                  {layout === 'two' && <span>更低</span>}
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
  return (
    <div className="di-spot" aria-label={`现价 ${price(refPx)}`}>
      <span>现价 <b className="num">{price(refPx)}</b></span>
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
  if (!cell) {
    return <span className={`di-side${right ? ' r' : ''} none`}><span className="di-none">暂无</span></span>;
  }
  const w = Math.max(2, (cell.side.apr / maxApr) * 86);
  return (
    <div className={`di-side ${cell.v}${right ? ' r' : ''}${right ? '' : ' win'}`}>
      <span className="di-track">
        <span className="di-rail"><span className="di-fill" style={{ width: `${w}%` }} /></span>
        <span className="di-apr num">
          <span className="di-apr-name">{LINKS[cell.v].name}</span>
          {pct(cell.side.apr)}
          {isTop && <em className={`di-top ${cell.v}`}>最高</em>}
        </span>
      </span>
    </div>
  );
}

function Kpis({ rows, venues, data, activeDate }: { rows: Row[]; venues: Venue[]; data: CompareResponse | null; activeDate: string | null }) {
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
        <dt>最高年化</dt>
        <dd>
          <span className="di-kpi-v num">{pct(best?.apr ?? null)}</span>
          <span className="di-kpi-sub">{best && <Mark v={best.v} />}目标价 {price(best?.r.strike)}</span>
        </dd>
      </div>
      <div className="di-kpi">
        <dt>{venues.length > 1 ? '可对照目标价' : '可选目标价'}</dt>
        <dd>
          <span className="di-kpi-v num">
            {venues.length > 1 ? <>{comparable}<span className="di-vs-sep">/</span><span className="di-kpi-of">{rows.length}</span></> : rows.length}
          </span>
          <span className="di-kpi-sub">
            {venues.length > 1
              ? (comparable ? `至少两家都有报价 · 这一天共 ${total} 档` : '这一天没有两家都能对上的档')
              : `${LINKS[venues[0]].name} 的目标价`}
          </span>
        </dd>
      </div>
      <div className="di-kpi">
        <dt>现价</dt>
        <dd>
          <span className="di-kpi-v num">{price(s.ref)}</span>
          <span className="di-kpi-sub">{chg != null ? `今日 ${spct(chg)}` : spotNames.length ? `${spotNames.join(' / ')} 行情` : '暂无行情'}</span>
        </dd>
      </div>
    </dl>
  );
}

function Verdict({ rows, venues, data, pf, now }: { rows: Row[]; venues: Venue[]; data: CompareResponse | null; pf: string; now: number }) {
  if (!data) return <p className="di-verdict-line">正在读取各家的报价…</p>;
  if (!rows.length) return <p className="di-verdict-line">{data.base} {dirName(data.dir)}：没有符合条件的目标价</p>;
  const expTs = Math.min(...rows.map((r) => r.expTs));
  const n = (v: number) => <b className="num">{v}</b>;
  const comparable = rows.filter((r) => present(r, venues).length >= 2);
  const wins = Object.fromEntries(VENUES.map((v) => [v, comparable.filter((r) => ranked(r, venues)[0]?.v === v && (ranked(r, venues)[1] ? ranked(r, venues)[0].side.apr > ranked(r, venues)[1].side.apr : false)).length])) as Record<Venue, number>;
  const ties = comparable.length - VENUES.reduce((s, v) => s + wins[v], 0);
  return (
    <p className="di-verdict-line">
      <span className="di-exp"><b>{expLabel(expTs)}</b>（北京时间）· {leftLabel(expTs, now)}</span>
      <span className="di-v2">
        {pf === 'all3'
          ? <>每家都能买的目标价 {n(rows.length)} 个</>
          : <>共 {n(rows.length)} 个目标价{venues.length > 1 && <>，可对照 {n(comparable.length)} 个</>}</>}
        {comparable.length > 0 && venues.length > 1 && (
          <>：{VENUES.filter((v) => venues.includes(v)).map((v, i) => <span key={v}>{i ? '，' : ''}{LINKS[v].name} 更高 {n(wins[v])} 个</span>)}{ties ? <>，并列 {n(ties)} 个</> : null}</>
        )}
      </span>
    </p>
  );
}

function Foot({ data }: { data: CompareResponse }) {
  const dot = (ok: boolean) => <span className={`di-dot ${ok ? 'ok' : 'err'}`} />;
  return (
    <p className="di-foot">
      {VENUES.map((v) => (
        <span key={v}>{dot(data.status[v].ok)}{LINKS[v].name} {data.counts[v]} 条{data.status[v].mode === 'public' ? '（公开接口）' : data.status[v].mode === 'signed' ? '（签名接口）' : ''}　</span>
      ))}
      {(VENUES.map((v) => data.errors[v]).filter(Boolean) as string[]).map((e) => <span key={e}>出错：{e}　</span>)}
      <br />
      各家都在到期日 16:00（北京时间）结算。年化是交易所给出的 APR，数据仅供参考，以交易所下单页为准。
      <br />
      Bitget、OKX、Binance、Bybit、Gate 的名称归各自公司所有。本工具独立比价，只跳转到各家申购页，不下单，与它们没有合作关系。
    </p>
  );
}

function Calc({ data, row, amt, onAmt }: { data: CompareResponse | null; row: Row | null; amt: string; onAmt: (v: string) => void }) {
  const sell = data?.dir === 'sell';
  const ccy = !data ? QUOTE : sell ? data.base : QUOTE;
  const other = !data ? 'BTC' : sell ? QUOTE : data.base;
  const ref = data?.spot.ref || null;
  const a = Number(amt) || 0;
  const toUsd = (v: number, c: string) => (c === QUOTE ? v : ref ? v * ref : null);

  let body: ReactNode = <p className="di-note">点左边任意一档，看这一档各家这一期能拿多少。</p>;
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
            {have.length < 2 ? `这个目标价只在 ${LINKS[have[0]].name} 能买，这一期利息` : same ? '这一期利息一样' : `选 ${LINKS[best].name} 这一期多赚`}
          </div>
          <div className="di-gain-v num">
            {have.length < 2 || same ? usd(toUsd(calcs[best].interest, ccy)) : usd(gap)}
            <small>{leftDays(row.days)}后到期</small>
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
                <div><dt>利息</dt><dd className="num">{fmtAmt(calcs[v].interest, ccy)}<small>{usd(toUsd(calcs[v].interest, ccy))}</small></dd></div>
                <div><dt>没到目标价<small>拿回 {ccy}</small></dt><dd className="num">{fmtAmt(calcs[v].keep, ccy)}</dd></div>
                <div><dt>到了目标价<small>换成 {other}</small></dt><dd className="num">{fmtAmt(calcs[v].ex, other)}</dd></div>
              </dl>
            </div>
          ))}
        </div>
        <div className="di-go">
          {have.map((v) => (
            <a key={v} className={`di-go-btn ${v}`} href={LINKS[v].url} target="_blank" rel="noopener noreferrer">
              <span className={`di-logo ${v}`} aria-hidden="true">{MARK[v]}</span>
              去 {LINKS[v].name} 申购
            </a>
          ))}
        </div>
        <p className="di-note">交易所页面不能直接定位到这一档。打开后选：<b>{data.base}/{QUOTE}</b> · {dirName(data.dir)} · {row.date.slice(5)} 到期 · 目标价 <b className="num">{price(row.strike)}</b>。</p>
        <p className="di-note">
          {sell
            ? `到期价格 ≥ ${price(row.strike)}，本金加利息按目标价卖成 ${QUOTE}；否则拿回 ${data.base}。`
            : `到期价格 ≤ ${price(row.strike)}，本金加利息按目标价买成 ${data.base}；否则拿回 ${QUOTE}。`}
          美元按现价 {price(ref)} 折算。
        </p>
      </>
    );
  }

  return (
    <aside className="di-calc" id="calc">
      <h2>收益试算</h2>
      <p className="di-calc-sub">{data && row ? `${data.base} ${dirName(data.dir)} · ${row.date.slice(5)} 到期 · 目标价 ${price(row.strike)}` : '点任意一档查看'}</p>
      <label className="di-field">
        投入
        <span className="di-input">
          <input
            inputMode="decimal"
            aria-label="投入数量"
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
