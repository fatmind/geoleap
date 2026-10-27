// 元宝 doctor（relay 版）：relay 连接、扩展在线、tab 结构自检
import { listTabs, evalTab, exitErr } from '../common.mjs';

let tabs;
try {
  tabs = await listTabs();
} catch (e) {
  exitErr(`relay 通道不可用: ${e.message}`);
}

const yb = tabs.filter((t) => (t.url || '').includes('yuanbao.tencent.com'));
if (!yb.length) exitErr('Chrome 里没有元宝 tab——不代表失败：send 会自动新建前台 tab');

const probe = yb.find((t) => t.active) || yb[0];
let st = null;
try {
  st = JSON.parse(await evalTab(probe.id, `(() => {
    const q = document.querySelector('.ql-editor');
    const mode = document.querySelector('[data-thinking-mode-switcher-trigger]');
    return JSON.stringify({
      vis: document.visibilityState,
      editor: !!q,
      modeBtn: mode ? (mode.textContent||'').trim() : null,
    });
  })()`));
} catch (e) {
  exitErr(`探测元宝 tab 失败: ${e.message}`);
}

const problems = [];
if (st.vis !== 'visible') problems.push(`探测 tab hidden（active=${probe.active}）——send 走「每轮新建前台 tab」架构，这不阻塞发送`);
if (!st.editor) problems.push('找不到 Quill 编辑器 .ql-editor');
if (!st.modeBtn) problems.push('找不到模式按钮 data-thinking-mode-switcher-trigger');

console.log(JSON.stringify({
  ok: problems.length === 0,
  channel: 'relay(:3459)',
  tabsSeen: yb.length,
  probeTab: probe.id,
  active: probe.active,
  mode: st.modeBtn,
  problems,
  note: 'send 不依赖既有 tab：会 ensureActiveTab（复用 active 或新建前台 tab）',
}, null, 1));
