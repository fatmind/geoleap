// auto-chat-db-yb 共享底层：走 chrome 扩展 relay（:3459），全程 JS，无 CDP
// 架构（2026-10-27 定稿）：每轮发送新建前台 tab → 发送 → 抓取 → 关 tab。
// 新 tab 天然是活动 tab（visible），避开「后台 tab rAF 冻结」「多窗口激活不了」两类故障；
// 连续跑时复用刚建的活动 tab，闲置超时或 tab 失效则重建。
const RELAY = 'http://127.0.0.1:3459';

export async function relay(op, params = {}, timeoutMs = 20000) {
  const res = await fetch(`${RELAY}/api/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, params, timeout: timeoutMs }),
  });
  const data = await res.json();
  if (data.error) throw new Error(`relay ${op}: ${data.error}`);
  return data.result;
}

export async function listTabs(filter) {
  const tabs = await relay('tab.list', {});
  return filter ? tabs.filter((t) => (t.url || '').includes(filter)) : tabs;
}

// 找「可用的」工作 tab：active 且可见。找不到返回 null
export async function findActiveTab(urlKeyword) {
  const tabs = await listTabs(urlKeyword);
  return tabs.find((t) => t.active) || null;
}

// 每轮入口：拿一个前台 tab。优先复用现有 active tab（先验证页面活着且可见），
// 没有就 tab.create 新建前台 tab。返回 { tabId, fresh }
export async function ensureActiveTab(urlKeyword, createUrl, healthCode) {
  const existing = await findActiveTab(urlKeyword);
  if (existing) {
    try {
      const r = await evalTab(existing.id, healthCode);
      const st = JSON.parse(r);
      if (st.vis === 'visible' && st.healthy) return { tabId: existing.id, fresh: false };
    } catch { /* tab 失效，走新建 */ }
  }
  const created = await relay('tab.create', { url: createUrl, active: true });
  // 等页面加载完
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    try {
      const r = await evalTab(created.id, 'JSON.stringify({ready: document.readyState})');
      if (JSON.parse(r).ready === 'complete') break;
    } catch { /* 还没挂上 */ }
  }
  return { tabId: created.id, fresh: true };
}

export async function evalTab(tabId, code, timeoutMs = 20000) {
  const r = await relay('page.eval', { tabId, code }, timeoutMs);
  if (typeof r === 'string') return r;
  if (r && r.error) throw new Error(`eval tab ${tabId}: ${r.error}`);
  return r;
}

// 页面内小工具：pointer 事件序列（豆包菜单这类对纯 click 不响应的控件用）
export const pointerSeqCode = (elExpr) => `(() => {
  const el = ${elExpr};
  if (!el) return 'no-el';
  const o = {bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true};
  el.dispatchEvent(new PointerEvent('pointerdown', o));
  el.dispatchEvent(new MouseEvent('mousedown', o));
  el.dispatchEvent(new PointerEvent('pointerup', o));
  el.dispatchEvent(new MouseEvent('mouseup', o));
  el.dispatchEvent(new MouseEvent('click', o));
  return 'ok';
})()`;

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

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
