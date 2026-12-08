const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 140)}`);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`不是 JSON：${text.slice(0, 80)}`);
  }
}

async function withRetry(run: () => Promise<Response>): Promise<Response> {
  let res = await run();
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 700));
    res = await run();
  }
  return res;
}

export async function getJson<T>(url: string, headers: Record<string, string> = {}, timeoutMs = 12_000): Promise<T> {
  const res = await withRetry(() => fetch(url, {
    headers: { accept: 'application/json', 'user-agent': UA, ...headers },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  }));
  return readJson<T>(res);
}

export async function postJson<T>(url: string, body: unknown, headers: Record<string, string> = {}, timeoutMs = 15_000): Promise<T> {
  const payload = JSON.stringify(body);
  const res = await withRetry(() => fetch(url, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': UA, ...headers },
    body: payload,
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  }));
  return readJson<T>(res);
}
