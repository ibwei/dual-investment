import { compare } from '@/lib/compare';
import { dirOk } from '@/lib/merge';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const base = (req.nextUrl.searchParams.get('base') || 'BTC').trim().toUpperCase();
  const quote = (req.nextUrl.searchParams.get('quote') || 'USDT').trim().toUpperCase();
  const dir = (req.nextUrl.searchParams.get('dir') || 'buy').trim();
  const fresh = req.nextUrl.searchParams.get('fresh') === '1';
  if (!/^[A-Z0-9]{1,20}$/.test(base) || !/^[A-Z0-9]{1,10}$/.test(quote)) {
    return NextResponse.json({ error: '币种参数不合法' }, { status: 400 });
  }
  if (!dirOk(dir)) {
    return NextResponse.json({ error: 'dir 只能是 buy 或 sell' }, { status: 400 });
  }
  try {
    const data = await compare(base, quote, dir, fresh);
    return NextResponse.json(data);
  } catch (e) {
    const message = e instanceof Error ? e.message : '读取失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
