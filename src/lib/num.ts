export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** 目标价对齐键：去掉浮点尾巴，保留有意义的小数。 */
export function strikeKey(n: number): string {
  const r = Math.round(n * 1e8) / 1e8;
  return r.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
}

export function shanghaiDate(ts: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ts));
}

export function clipErr(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/\s+/g, ' ').slice(0, 180);
}
