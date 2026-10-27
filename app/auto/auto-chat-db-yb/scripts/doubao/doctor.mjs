// 豆包 doctor：tab 在位、编辑器结构、发送按钮、模式按钮自检
import { health, findTargets, activate, evalJS, exitErr } from '../common.mjs';

const healthRes = await health();
if (!healthRes.connected) exitErr(`cdp-proxy 未连接 Chrome: ${JSON.stringify(healthRes)}`);

// 首页 tab（/chat 结尾）或任一会话页都算在位；优先首页（发新会话用它）
const tabs = await findTargets('doubao.com/chat');
if (!tabs.length) exitErr('未找到豆包 tab，请先打开 doubao.com/chat');

const home = tabs.find((t) => /doubao\.com\/chat\/?$/.test(t.url)) || tabs[0];
await activate(home.targetId);

const { value } = await evalJS(home.targetId, `(() => {
  const pm = document.querySelector('.ProseMirror');
  const send = document.querySelector('[data-testid=chat_input_send_button]');
  const mode = document.querySelector('[data-testid=chat_input_action_model]');
  return JSON.stringify({
    url: location.href,
    visible: document.visibilityState,
    editor: pm ? { display: getComputedStyle(pm).display, text: (pm.textContent||'').slice(0,20) } : null,
    sendBtn: send ? { disabled: send.disabled } : null,
    modeBtn: mode ? (mode.textContent||'').trim() : null,
    loginHint: /登入|登录|log ?in/i.test(document.body.innerText.slice(0, 2000)),
  });
})()`);
const st = JSON.parse(value);

const problems = [];
if (st.visible !== 'visible') problems.push('tab 不在前台');
if (!st.editor || st.editor.display === 'none') problems.push('ProseMirror 编辑器不可见（composer 未加载或结构变化）');
// 空输入时发送按钮可能尚未渲染（有文本才出现），不算问题；send.mjs 输入后会再等它
if (!st.modeBtn) problems.push('找不到模式按钮 chat_input_action_model');

console.log(JSON.stringify({
  ok: problems.length === 0,
  targetId: home.targetId,
  url: st.url,
  mode: st.modeBtn,
  problems,
  hint: problems.length ? '若结构变化，重新探 DOM 后更新本 skill 的选择器' : '可以发送',
}, null, 1));
