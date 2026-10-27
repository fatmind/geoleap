// 元宝 doctor：tab 在位、Quill 编辑器、发送按钮、模式按钮自检
import { health, findTargets, activate, evalJS, exitErr } from '../common.mjs';

const healthRes = await health();
if (!healthRes.connected) exitErr(`cdp-proxy 未连接 Chrome: ${JSON.stringify(healthRes)}`);

const tabs = await findTargets('yuanbao.tencent.com');
if (!tabs.length) exitErr('未找到元宝 tab，请先打开 yuanbao.tencent.com');

const tab = tabs[0];
await activate(tab.targetId);

const { value } = await evalJS(tab.targetId, `(() => {
  const q = document.querySelector('.ql-editor');
  const send = document.querySelector('#yuanbao-send-btn');
  const mode = document.querySelector('[data-thinking-mode-switcher-trigger]');
  return JSON.stringify({
    url: location.href,
    visible: document.visibilityState,
    quill: q ? { editable: q.getAttribute('contenteditable'), text: (q.textContent||'').slice(0,20) } : null,
    sendBtn: send ? { disabledClass: /disabled/.test(send.className) } : null,
    modeBtn: mode ? { text: (mode.textContent||'').trim(), active: getComputedStyle(mode).backgroundColor === 'rgba(0, 178, 89, 0.05)' } : null,
  });
})()`);
const st = JSON.parse(value);

const problems = [];
if (st.visible !== 'visible') problems.push('tab 不在前台');
if (!st.quill) problems.push('找不到 Quill 编辑器 .ql-editor');
if (!st.sendBtn) problems.push('找不到发送按钮 #yuanbao-send-btn');
if (!st.modeBtn) problems.push('找不到模式按钮 data-thinking-mode-switcher-trigger');

console.log(JSON.stringify({
  ok: problems.length === 0,
  targetId: tab.targetId,
  url: st.url,
  mode: st.modeBtn,
  problems,
}, null, 1));
