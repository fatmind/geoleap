// 豆包 send：激活 tab → （可选）设模式 → 输入 → clickAt 发送 → 等会话建立
// 用法: node send.mjs --text "问题" [--mode quick|expert] [--targetId xxx] [--timeoutMs 45000]
import { findTargets, activate, evalJS, clickAt, waitFor, sleep, parseArgs, exitErr } from '../common.mjs';

const args = parseArgs(process.argv.slice(2));
const text = args.text;
if (!text) exitErr('缺少 --text');

const tabs = await findTargets('doubao.com/chat');
if (!tabs.length) exitErr('未找到豆包 tab');
const home = args.targetId ? tabs.find((t) => t.targetId === args.targetId) : tabs.find((t) => /doubao\.com\/chat\/?$/.test(t.url)) || tabs[0];
if (!home) exitErr(`未找到指定 targetId=${args.targetId} 的豆包 tab`);
const tid = home.targetId;

// 1. 激活到前台（硬前置）
await activate(tid);
await sleep(300);

// 2. 发送前查重：已在会话页且编辑器为空 → 上轮消息可能刚发出，避免重复
const urlBefore = (await evalJS(tid, 'location.href')).value;
if (!/doubao\.com\/chat\/?$/.test(urlBefore)) {
  exitErr(`当前不是 /chat 首页 (${urlBefore})，若要继续请人工确认上一条已处理`);
}

// 3. 设模式（豆包模式按会话生效，新会话必须重选）
if (args.mode) {
  const modeMap = { quick: '快速', expert: '專家' };
  const want = modeMap[args.mode];
  if (!want) exitErr(`--mode 只支持 quick|expert，收到 ${args.mode}`);
  const { value: curMode } = await evalJS(tid, `(document.querySelector('[data-testid=chat_input_action_model]')||{textContent:'?'}).textContent.trim()`);
  if (curMode !== want) {
    // 打开菜单（真实点击）
    await clickAt(tid, '[data-testid="chat_input_action_model"]');
    await sleep(600);
    // 给目标选项打临时标记（span 文本匹配，y<720 排除按钮本体）
    const { value: marked } = await evalJS(tid, `(() => {
      const sp=[...document.querySelectorAll('span')].filter(e=>(e.textContent||'').trim()===${JSON.stringify(want)} && e.getBoundingClientRect().width>0 && e.getBoundingClientRect().y<720).pop();
      if(!sp) return 'no-option';
      const el=sp.closest('div.h-38') || sp.parentElement.parentElement;
      el.setAttribute('data-wc3-mode-opt','target');
      return 'marked';
    })()`);
    if (marked !== 'marked') exitErr(`模式菜单里找不到「${want}」选项`);
    await clickAt(tid, '[data-wc3-mode-opt="target"]');
    await sleep(400);
    // 清理临时属性
    await evalJS(tid, `(() => { const m=document.querySelector('[data-wc3-mode-opt]'); if(m) m.removeAttribute('data-wc3-mode-opt'); return 1; })()`);
  }
  // 复核
  const { value: modeNow } = await evalJS(tid, `(document.querySelector('[data-testid=chat_input_action_model]')||{textContent:'?'}).textContent.trim()`);
  if (modeNow !== want) exitErr(`模式切换失败：期望 ${want}，实际 ${modeNow}`);
}

// 4. 输入（aria ref 现拉现用；首页编辑器可能是 textbox 也可能是空 paragraph，按树实况选）
const treeText = await (await fetch(`http://127.0.0.1:3456/aria-tree?target=${tid}`)).text();
let role = null;
if (/\[ref=e\d+\] textbox/.test(treeText)) role = 'textbox';
else if (/\[ref=e\d+\] paragraph(?!\s*:)/.test(treeText)) role = 'paragraph';
if (!role) exitErr('aria 树里没找到编辑器节点（textbox/paragraph）');
let typed = null;
try {
  const res = await fetch(`http://127.0.0.1:3456/type-aria?target=${tid}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, name: '', text }),
  });
  typed = await res.json();
} catch (e) {
  exitErr(`type-aria 失败: ${e.message}`);
}
if (!typed || typed.error) exitErr(`type-aria 失败: ${JSON.stringify(typed)}`);

// 确认文本进了编辑器
const { value: pmText } = await evalJS(tid, `(document.querySelector('.ProseMirror')||{textContent:''}).textContent`);
if (pmText !== text) exitErr(`编辑器文本未同步（rAF 未恢复或结构变化）: got ${JSON.stringify((pmText||'').slice(0,30))}`);

// 5. 等按钮可用并发送
const btnReady = await waitFor(tid, `(() => { const b=document.querySelector('[data-testid=chat_input_send_button]'); return b && !b.disabled; })()`, { timeoutMs: 8000 });
if (btnReady !== true) exitErr('发送按钮 8s 内未点亮（disabled=true）');
await clickAt(tid, '[data-testid="chat_input_send_button"]');

// 6. 等发送成功：编辑器清空 + URL 变会话页
const sent = await waitFor(tid, `(() => {
  const pm=(document.querySelector('.ProseMirror')||{textContent:'x'}).textContent;
  return (pm==='' && /doubao\\.com\\/chat\\/\\d+/.test(location.href)) ? location.href : false;
})()`, { timeoutMs: parseInt(args.timeoutMs || '45000'), intervalMs: 800 });
if (sent === true || typeof sent !== 'string') exitErr(`发送未确认（编辑器未清空或 URL 未变）: ${JSON.stringify(sent)}`);

console.log(JSON.stringify({ ok: true, url: sent, mode: args.mode || '(当前按钮态)', sentAt: new Date().toISOString() }));
