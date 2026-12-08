import { coins } from '@/lib/coins';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const quote = (req.nextUrl.searchParams.get('quote') || 'USDT').trim().toUpperCase();
  const fresh = req.nextUrl.searchParams.get('fresh') === '1';
  if (!/^[A-Z0-9]{1,10}$/.test(quote)) {
    return NextResponse.json({ error: 'quote 不合法' }, { status: 400 });
  }
  try {
    return NextResponse.json(await coins(quote, fresh));
  } catch (e) {
    const message = e instanceof Error ? e.message : '读取失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
