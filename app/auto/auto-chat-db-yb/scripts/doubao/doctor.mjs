// 豆包 doctor（relay 版）：relay 连接、扩展在线、tab 结构自检
import { listTabs, evalTab, exitErr } from '../common.mjs';

// relay 可达 & 扩展已连（tab.list 会走扩展）
let tabs;
try {
  tabs = await listTabs();
} catch (e) {
  exitErr(`relay 通道不可用: ${e.message}`);
}

const db = tabs.filter((t) => (t.url || '').includes('doubao.com/chat'));
if (!db.length) exitErr('Chrome 里没有豆包 tab（relay 能看到 20 个 tab 但无 doubao）——不代表失败：send 会自动新建前台 tab');

// 拿任一豆包 tab 查结构（即使非 active 也能查，只要 rAF 没被完全冻结）
const probe = db.find((t) => t.active) || db[0];
let st = null;
try {
  st = JSON.parse(await evalTab(probe.id, `(() => {
    const pm = document.querySelector('.ProseMirror');
    const mode = document.querySelector('[data-testid=chat_input_action_model]');
    return JSON.stringify({
      vis: document.visibilityState,
      editor: pm ? getComputedStyle(pm).display !== 'none' : false,
      modeBtn: mode ? (mode.textContent||'').trim() : null,
    });
  })()`));
} catch (e) {
  exitErr(`探测豆包 tab 失败: ${e.message}`);
}

const problems = [];
if (st.vis !== 'visible') problems.push(`探测 tab hidden（active=${probe.active}）——send 走「每轮新建前台 tab」架构，这不阻塞发送，但说明多窗口布局又变了`);
if (!st.editor) problems.push('ProseMirror 编辑器不可见（页面可能被压到未加载态）');
if (!st.modeBtn) problems.push('找不到模式按钮 chat_input_action_model');

console.log(JSON.stringify({
  ok: problems.length === 0,
  channel: 'relay(:3459)',
  tabsSeen: db.length,
  probeTab: probe.id,
  active: probe.active,
  mode: st.modeBtn,
  problems,
  note: 'send 不依赖既有 tab：会 ensureActiveTab（复用 active 或新建前台 tab）',
}, null, 1));
