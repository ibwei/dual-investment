#!/usr/bin/env node
// 在自有服务器上转发币安公开 bapi。不需要币安密钥。
// Cloudflare Worker 带着 x-proxy-token 来要，由这台机器的 IP 去请求 www.binance.com。
import http from 'node:http';

const PORT = Number(process.env.PORT || 8788);
const TOKEN = process.env.BINANCE_PROXY_TOKEN || '';
const UPSTREAM = 'https://www.binance.com';

const browser = {
  accept: 'application/json',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  clienttype: 'web',
  lang: 'zh-CN',
  origin: UPSTREAM,
  referer: `${UPSTREAM}/zh-CN/dual-investment`,
  'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
};

const server = http.createServer(async (req, res) => {
  if (!TOKEN || req.headers['x-proxy-token'] !== TOKEN) {
    res.writeHead(401, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('unauthorized');
    return;
  }
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }
  if (!url.pathname.startsWith('/bapi/')) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
    return;
  }
  try {
    const upstream = await fetch(UPSTREAM + url.pathname + url.search, { headers: browser });
    const body = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch (err) {
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(err instanceof Error ? err.message : 'upstream failed');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`binance-forward listening on 127.0.0.1:${PORT}\n`);
});
