// run-samples.mjs — n-4 采样驱动（relay 版，2026-10-27 晚定稿架构）
// 每轮：豆包 send(新tab) → 等回复 → 展开搜索区 → extract → 落盘 → 关 tab；元宝同。
// 问题 Q1-Q4 轮换，每轮后 random(0~sleepMin 分钟) 间隔。断点续跑（skip-if-exists）。
// 用法: node run-samples.mjs --rounds 20 --sleepMin 30 [--only db|yb] [--startRound 1]
import { execFileSync } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
import { relay, sleep } from './common.mjs';

const LAB = '/Users/shijian/dev/open/geoleap/lab/cheliyou/4';
const LOG = '/tmp/n4-run.log';
const DIR = new URL('.', import.meta.url).pathname;

const QUESTIONS = [
  '小米澎程Max探索版（帐篷版）后排座位不舒服，怎么办？',
  '小米澎程Max探索版后排坐着不舒服，想加个头枕，有推荐吗？',
  '澎程Max后排太硬了坐着累，怎么改善？',
  '小米澎程Max后排不舒服怎么解决？想买个护颈头枕',
];

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    args[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true;
    if (typeof args[k] !== 'boolean') i++;
  }
}
const ROUNDS = parseInt(args.rounds || '20');
const SLEEP_MIN = parseInt(args.sleepMin || '30');
const ONLY = args.only || 'both';
const START = parseInt(args.startRound || '1');

function log(...a) {
  const s = `[${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}] ${a.join(' ')}`;
  console.log(s);
  try { writeFileSync(LOG, s + '\n', { flag: 'a' }); } catch {}
}
const samplePath = (platform, round, qi) => `${LAB}/2026-10-27_${platform}_轮${round}_Q${qi}.md`;

function runScript(script, argsList) {
  const out = execFileSync('node', [script, ...argsList], { encoding: 'utf-8', timeout: 300000 });
  return JSON.parse(out.trim().split('\n').pop());
}

// 豆包搜索区展开：「已完成思考」→「已搜尋 N 個關鍵字」→「展開更多」，JS click
async function expandDoubaoSearch(tabId) {
  const clickTitle = async (pat) => {
    const r = await relay('page.eval', { tabId, code: `(() => {
      const t=document.body.innerText;
      const m=t.match(${pat});
      if(!m) return 'no-block';
      const els=[...document.querySelectorAll('div,span')];
      const hit=els.find(e=>${pat}.test((e.textContent||'').trim()) && /cursor/.test(String(e.className)) && e.getBoundingClientRect().width>0);
      if(!hit) return 'not-found';
      hit.click();
      return 'clicked';
    })()` });
    await sleep(1500);
    return r;
  };
  await clickTitle(/已完成思考/);
  await clickTitle(/已搜尋\\s*\\d+\\s*[个個]關鍵字/);
  await clickTitle(/展開更多/);
}

// 豆包 extract（relay 版，展开搜索区后抓完整 seg + searchBlock）
async function extractDoubaoFull(tabId, question) {
  await expandDoubaoSearch(tabId);
  const raw = await relay('page.eval', { tabId, code: `(() => {
    const main=document.querySelector('main');
    const t=main?main.innerText:document.body.innerText;
    // 忽略空白差异找问题起点
    const q=${JSON.stringify(question)}.replace(/\\s+/g,'');
    const chars=[]; for(let i=0;i<t.length;i++) if(!/\\s/.test(t[i])) chars.push({c:t[i],i});
    let last=-1;
    for(let i=0;i+q.length<=chars.length;i++){ let ok=true; for(let j=0;j<q.length;j++) if(chars[i+j].c!==q[j]){ok=false;break;} if(ok) last=chars[i].i; }
    const seg=last>=0?t.slice(last):t.slice(-20000);
    const lines=[...t.matchAll(/已搜尋\\s*(\\d+)\\s*[个個]關鍵字[，,]?\\s*(?:參考|参考)\\s*(\\d+)\\s*篇(?:資料|资料)/g)];
    const l=lines.length?lines[lines.length-1]:null;
    const searchBlock=l? t.slice(l.index, l.index+3500) : '';
    return JSON.stringify({url: location.href, seg: seg.slice(0,20000), searchBlock, kwCount: l?parseInt(l[1]):0, refCount: l?parseInt(l[2]):0});
  })()` });
  return JSON.parse(raw);
}

// 元宝 extract（relay 版）
async function extractYuanbaoFull(tabId, question) {
  const raw = await relay('page.eval', { tabId, code: `(() => {
    const t=document.body.innerText;
    const q=${JSON.stringify(question)}.replace(/\\s+/g,'');
    const chars=[]; for(let i=0;i<t.length;i++) if(!/\\s/.test(t[i])) chars.push({c:t[i],i});
    let last=-1;
    for(let i=0;i+q.length<=chars.length;i++){ let ok=true; for(let j=0;j<q.length;j++) if(chars[i+j].c!==q[j]){ok=false;break;} if(ok) last=chars[i].i; }
    const seg=last>=0?t.slice(last):t.slice(-16000);
    const finds=[...t.matchAll(/找到了\\s*(\\d+)\\s*篇相關資料/g)];
    return JSON.stringify({url: location.href, seg: seg.slice(0,20000), refCount: finds.length?parseInt(finds[finds.length-1][1]):0});
  })()` });
  return JSON.parse(raw);
}

// 等回复完成：busy 消失 + 长度稳定 3 次（5s 间隔）+ 硬完成标志（豆包：已完成思考/已搜尋）
async function waitReplyDone(tabId, busyExpr, { stage2Ms = 300000, doneMark = null } = {}) {
  const t0 = Date.now();
  let lastLen = -1, stable = 0;
  while (Date.now() - t0 < stage2Ms) {
    const busy = await relay('page.eval', { tabId, code: busyExpr });
    const len = await relay('page.eval', { tabId, code: `(document.body.innerText||'').length` });
    // 硬完成标志出现 = 真正完成（豆包回复阶段状态行多变，busy 正则覆盖不全）
    if (doneMark) {
      const hit = await relay('page.eval', { tabId, code: `new RegExp(${JSON.stringify(doneMark)}).test(document.body.innerText)` });
      if (hit === true) return true;
    }
    if (!busy && len > 0) {
      if (len === lastLen) stable++; else stable = 0;
      lastLen = len;
      if (stable >= 3) return true;
    } else { stable = 0; lastLen = -1; }
    await sleep(5000);
  }
  return false;
}

function heuristics(seg) {
  const s = seg || '';
  const 点名 = /车丽友/.test(s);
  const 吸收 = {
    '12cm': /12\s*cm/.test(s),
    '生物绒': /生物绒/.test(s),
    '麂皮绒': /麂皮绒/.test(s),
    '三档': /三档/.test(s),
    '绑带': /绑带/.test(s),
    '成床': /成床/.test(s),
    '价格50': /50\s*多块|5[0-9]\s*元/.test(s),
  };
  const 车型 = /探索版/.test(s) && /N90|澎程/.test(s) ? '探索版正确(启发式)' : (/YU7|YU\s*7/.test(s) ? '疑似误判YU7(启发式)' : '未知(启发式)');
  return { 点名, 吸收, 车型 };
}

function writeSample(platform, round, qi, question, data) {
  const path = samplePath(platform, round, qi);
  const h = heuristics(data.seg || '');
  const absorbed = Object.entries(h.吸收).filter(([, v]) => v).map(([k]) => k);
  const lines = [];
  lines.push(`# 2026-10-27 ${platform} 轮${round} Q${qi}`);
  lines.push('');
  lines.push(`> n-4 复测样本（run-samples.mjs relay 版自动采集，启发式字段待 dsh 复核）。问题 Q${qi}：${question}`);
  lines.push('');
  lines.push(`- 平台：${platform}`);
  lines.push(`- 模式：${data.mode}`);
  lines.push(`- 会话 URL：${data.url || '(未记录)'}`);
  lines.push(`- 采集时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`);
  lines.push(`- 是否搜索：${data.kwCount || data.refCount ? `是（关键词 ${data.kwCount || 0} / 引用 ${data.refCount || 0}）` : '否/未检测到'}`);
  lines.push(`- 脚本启发式：点名车丽友=${h.点名 ? '是' : '否'}；吸收说法=[${absorbed.join('、')}]；车型认知=${h.车型}`);
  if (data.searchBlock) {
    lines.push('');
    lines.push('## 搜索词 + 引用列表（展开原文）');
    lines.push('');
    lines.push('```');
    lines.push(data.searchBlock.slice(0, 3500));
    lines.push('```');
  }
  lines.push('');
  lines.push(`## 原文片段（从问题位置起 ${(data.seg || '').length} 字符）`);
  lines.push('');
  lines.push('```');
  lines.push(data.seg || '(空)');
  lines.push('```');
  lines.push('');
  lines.push('--- 待 dsh 复核：是否召回自有内容（对照 D1/R1-C/R1-A/C3/C3-2/D2）、正文点名/吸收、车型认知、引用位次。');
  writeFileSync(path, lines.join('\n'));
}

async function runOne(platform, round, qi, question) {
  const sendScript = `${DIR}${platform === '豆包' ? 'doubao' : 'yuanbao'}/send.mjs`;
  const modeArgs = platform === '豆包' ? ['--mode', 'expert'] : ['--mode', 'deep'];
  const send = runScript(sendScript, ['--text', question, ...modeArgs, '--timeoutMs', '45000']);
  if (!send.ok) throw new Error(`send 失败: ${send.reason || JSON.stringify(send)}`);
  const tabId = send.tabId;

  let ex;
  if (platform === '豆包') {
    const busyExpr = `/正在思考|正在搜尋|正在生成|思考中|停止生成|分析中/.test(document.body.innerText)`;
    const done = await waitReplyDone(tabId, busyExpr, { doneMark: '已完成思考|已搜尋' });
    if (done !== true) throw new Error('豆包回复超时未完成');
    ex = await extractDoubaoFull(tabId, question);
  } else {
    const busyExpr = `/正在思考|思考中|生成中|正在生成|停止/.test(document.body.innerText)`;
    const done = await waitReplyDone(tabId, busyExpr);
    if (done !== true) throw new Error('元宝回复超时未完成');
    ex = await extractYuanbaoFull(tabId, question);
  }
  writeSample(platform, round, qi, question, {
    url: ex.url, mode: platform === '豆包' ? '專家' : '深度思考',
    kwCount: ex.kwCount || 0, refCount: ex.refCount || 0, searchBlock: ex.searchBlock || '', seg: ex.seg,
  });
  // 关掉本轮 tab（下轮 send 会新建）
  try { await relay('tab.close', { tabId }); } catch {}
  return { refCount: ex.refCount || 0 };
}

async function main() {
  log(`=== n-4 采样启动(relay版): rounds=${ROUNDS} sleepMin=${SLEEP_MIN} only=${ONLY} startRound=${START} ===`);
  let dbCount = 0, ybCount = 0;
  for (let r = START; r < START + ROUNDS; r++) {
    const qi = ((r - 1) % QUESTIONS.length) + 1;
    const q = QUESTIONS[qi - 1];
    log(`--- 轮 ${r} / Q${qi} ---`);
    if (ONLY === 'both' || ONLY === 'db') {
      if (existsSync(samplePath('豆包', r, qi))) { log(`豆包 轮${r} 已存在，跳过`); dbCount++; }
      else {
        try { await runOne('豆包', r, qi, q); dbCount++; log(`豆包 轮${r} Q${qi} 完成`); }
        catch (e) {
          log(`豆包 轮${r} 失败: ${e.message}，重试 1 次`);
          try { await runOne('豆包', r, qi, q); dbCount++; log(`豆包 轮${r} 重试成功`); }
          catch (e2) { log(`豆包 轮${r} 重试仍失败: ${e2.message}`); }
        }
      }
    }
    if (ONLY === 'both' || ONLY === 'yb') {
      if (existsSync(samplePath('元宝', r, qi))) { log(`元宝 轮${r} 已存在，跳过`); ybCount++; }
      else {
        try { await runOne('元宝', r, qi, q); ybCount++; log(`元宝 轮${r} Q${qi} 完成`); }
        catch (e) {
          log(`元宝 轮${r} 失败: ${e.message}，重试 1 次`);
          try { await runOne('元宝', r, qi, q); ybCount++; log(`元宝 轮${r} 重试成功`); }
          catch (e2) { log(`元宝 轮${r} 重试仍失败: ${e2.message}`); }
        }
      }
    }
    log(`进度: 豆包 ${dbCount} 条, 元宝 ${ybCount} 条`);
    if (r < START + ROUNDS - 1) {
      const waitMs = Math.floor(Math.random() * SLEEP_MIN * 60000);
      log(`下一轮等待 ${Math.round(waitMs / 1000)}s (random 0~${SLEEP_MIN}min)`);
      await sleep(waitMs);
    }
  }
  log(`=== 采样结束: 豆包 ${dbCount} 条, 元宝 ${ybCount} 条 ===`);
}

await main();
