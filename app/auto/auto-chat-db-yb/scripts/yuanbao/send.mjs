// 元宝 send：激活 tab → （可选）设模式 → 输入 Quill → clickAt 发送 → 等会话建立
// 用法: node send.mjs --text "问题" [--mode quick|deep] [--targetId xxx] [--timeoutMs 30000]
import { findTargets, activate, evalJS, clickAt, waitFor, sleep, parseArgs, exitErr } from '../common.mjs';

const args = parseArgs(process.argv.slice(2));
const text = args.text;
if (!text) exitErr('缺少 --text');

const tabs = await findTargets('yuanbao.tencent.com');
if (!tabs.length) exitErr('未找到元宝 tab');
const tab = args.targetId ? tabs.find((t) => t.targetId === args.targetId) : tabs[0];
if (!tab) exitErr(`未找到指定 targetId=${args.targetId}`);
const tid = tab.targetId;

// 1. 激活（硬前置：后台 tab rAF 冻结，Quill 状态不同步、按钮常 disabled）
await activate(tid);
await sleep(300);

// 2. 发送前查重：会话列表顶部标题若等于待发文本，说明上轮已发出
const { value: dup } = await evalJS(tid, `(() => {
  const items=[...document.querySelectorAll('[class*=conv]')];
  const first=items.map(e=>(e.textContent||'').trim()).find(t=>t.length>2);
  return first || '';
})()`);
if (dup && dup.includes(text)) exitErr(`会话列表顶部已是「${dup.slice(0, 30)}」，疑似上一轮已发出，跳过避免重复`);

// 3. 设模式（可选）：JS click 即可（按钮和菜单选项对合成事件不敏感）
if (args.mode) {
  const modeMap = { quick: '快速回答', deep: '深度思考' };
  const want = modeMap[args.mode];
  if (!want) exitErr(`--mode 只支持 quick|deep，收到 ${args.mode}`);
  const { value: curMode } = await evalJS(tid, `(document.querySelector('[data-thinking-mode-switcher-trigger]')||{textContent:'?'}).textContent.trim()`);
  if (curMode !== want) {
    await evalJS(tid, `(() => { const b=document.querySelector('[data-thinking-mode-switcher-trigger]'); b.click(); return 1; })()`);
    await sleep(600);
    const { value: picked } = await evalJS(tid, `(() => {
      const dd=[...document.querySelectorAll('div')].find(e=>String(e.className).includes('z-[2500]') && e.getBoundingClientRect().width>0 && e.textContent.includes(${JSON.stringify(want)}));
      if(!dd) return 'no-dropdown';
      const opt=[...dd.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(want)}));
      if(!opt) return 'no-option';
      opt.click();
      return 'picked';
    })()`);
    if (picked !== 'picked') exitErr(`模式下拉里找不到「${want}」: ${picked}`);
    await sleep(500);
  }
  const { value: modeNow } = await evalJS(tid, `(document.querySelector('[data-thinking-mode-switcher-trigger]')||{textContent:'?'}).textContent.trim()`);
  if (modeNow !== want) exitErr(`模式切换失败：期望 ${want}，实际 ${modeNow}`);
}

// 4. 输入 Quill：聚焦 + Input.insertText（type-aria 走 paragraph ref 或直接 eval focus）
const tree = await (await fetch(`http://127.0.0.1:3456/aria-tree?target=${tid}`)).text();
// 元宝编辑器在 aria 树是空 paragraph（「石建」段落之后的那个），直接用 eval focus + insertText 更稳
// 先 eval focus
await evalJS(tid, `(() => { const q=document.querySelector('.ql-editor'); q.focus(); return document.activeElement===q; })()`);
// type-aria 需要 ref；改用两步：execCommand 不可靠，走 CDP insertText——proxy 没有独立 insertText 端点，用 type-aria 配 paragraph ref
// 找 aria 树里编辑器对应的 paragraph ref：拉树后解析
const refMatch = [...tree.matchAll(/\[ref=(e\d+)\] paragraph(?!\s*:)/g)];
if (!refMatch.length) exitErr('aria 树里没找到编辑器 paragraph ref');
const ref = refMatch[refMatch.length - 1][1]; // 取最后一个空 paragraph（composer 区在树尾部）
const res = await fetch(`http://127.0.0.1:3456/type-aria?target=${tid}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ role: 'paragraph', name: '', text }),
});
const typed = await res.json();
if (!typed || typed.error) exitErr(`type-aria 失败: ${JSON.stringify(typed)}`);

// 确认 Quill 同步
const { value: qlText } = await evalJS(tid, `(document.querySelector('.ql-editor')||{textContent:''}).textContent`);
if (qlText !== text) exitErr(`Quill 文本未同步: got ${JSON.stringify((qlText||'').slice(0,30))}`);

// 5. 等按钮解除 disabled 并发送
const ready = await waitFor(tid, `(() => { const b=document.querySelector('#yuanbao-send-btn'); return b && !/disabled/.test(b.className); })()`, { timeoutMs: 8000 });
if (ready !== true) exitErr('发送按钮 8s 内未解除 disabled');
await clickAt(tid, '#yuanbao-send-btn');

// 6. 等发送成功：编辑器清空
const sent = await waitFor(tid, `(document.querySelector('.ql-editor')||{textContent:'x'}).textContent==='' ? 'cleared' : false`, { timeoutMs: parseInt(args.timeoutMs || '30000'), intervalMs: 800 });
if (sent !== 'cleared') exitErr(`发送未确认（编辑器未清空）: ${JSON.stringify(sent)}`);

console.log(JSON.stringify({ ok: true, mode: args.mode || '(当前按钮态)', sentAt: new Date().toISOString() }));
