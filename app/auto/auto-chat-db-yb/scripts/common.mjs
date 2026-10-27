// auto-chat-db-yb 共享底层：HTTP 调 cdp-proxy（:3456）
// 约定：所有请求 --noproxy 直连；/eval body 是裸 JS 表达式字符串
const PROXY = 'http://127.0.0.1:3456';

async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${PROXY}${path}`, {
    method,
    body,
    headers: method === 'POST' ? { 'Content-Type': 'text/plain' } : undefined,
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`proxy 返回非 JSON (${res.status}): ${text.slice(0, 200)}`);
  }
}

export async function health() {
  return call('/health');
}

export async function targets() {
  return call('/targets');
}

// 按 URL 关键词找 targetId（返回全部匹配，含 url/title）
export async function findTargets(urlKeyword) {
  const list = await targets();
  return list.filter((t) => (t.url || '').includes(urlKeyword));
}

// 激活 tab 到前台并等 visible（后台 tab rAF 冻结会导致输入/按钮全部失效，发送前必须）
export async function activate(targetId, { timeoutMs = 5000 } = {}) {
  await call(`/activate?target=${targetId}`);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const { value } = await evalJS(targetId, 'document.visibilityState');
    if (value === 'visible') return true;
    await sleep(200);
  }
  throw new Error(`activate 后 tab 仍不可见 (targetId=${targetId})`);
}

// 在页面执行 JS 表达式，返回 value
export async function evalJS(targetId, expr) {
  const res = await call(`/eval?target=${targetId}`, { method: 'POST', body: expr });
  if (res.error) throw new Error(`eval 失败: ${res.error}`);
  return res;
}

export async function ariaTree(targetId) {
  const res = await fetch(`${PROXY}/aria-tree?target=${targetId}`);
  return res.text();
}

// 真实鼠标点击（trusted 事件），body 是裸 CSS selector
export async function clickAt(targetId, selector) {
  return call(`/clickAt?target=${targetId}`, { method: 'POST', body: selector });
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// 轮询直到 evalJS 返回 truthy 或超时；返回最后一次 value
export async function waitFor(targetId, expr, { timeoutMs = 30000, intervalMs = 500 } = {}) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeoutMs) {
    try {
      const { value } = await evalJS(targetId, expr);
      last = value;
      if (value) return value;
    } catch (e) {
      last = String(e.message || e);
    }
    await sleep(intervalMs);
  }
  return last;
}

// 命令行 --key value / --flag 解析
export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        out[key] = next;
        i++;
      } else {
        out[key] = true;
      }
    } else {
      out._.push(a);
    }
  }
  return out;
}

export function exitErr(reason) {
  console.log(JSON.stringify({ ok: false, reason }));
  process.exit(1);
}
