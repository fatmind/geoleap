// analyze-samples.mjs — n-4 样本汇总：扫描 lab/cheliyou/4/ 的 2026-10-27_*_轮*_Q*.md，
// 提取每条字段输出汇总表 + 初步规律统计。
// 用法: node scripts/analyze-samples.mjs
import { readFileSync, readdirSync } from 'node:fs';

const LAB = '/Users/shijian/dev/open/geoleap/lab/cheliyou/4';
const files = readdirSync(LAB).filter((f) => /^2026-10-27_(豆包|元宝)_轮\d+_Q\d+\.md$/.test(f)).sort();

const rows = [];
for (const f of files) {
  const t = readFileSync(`${LAB}/${f}`, 'utf-8');
  const m = f.match(/^2026-10-27_(豆包|元宝)_轮(\d+)_Q(\d+)\.md$/);
  const platform = m[1], round = parseInt(m[2]), qi = parseInt(m[3]);
  const segM = t.match(/## 原文片段.*?\n```\n(.*?)\n```/s);
  const seg = segM ? segM[1] : '';
  const sbM = t.match(/## 搜索词.*?\n```\n(.*?)\n```/s);
  const sb = sbM ? sbM[1] : '';
  const kw = t.match(/已搜尋\s*(\d+)\s*[个個]關鍵字/);
  const ref = t.match(/(?:參考|参考)\s*(\d+)\s*篇(?:資料|资料)/) || t.match(/找到了\s*(\d+)\s*篇/);
  const heur = t.match(/脚本启发式：(.*)/);
  const h = heur ? heur[1] : '';
  // 自有内容命中：搜索区或正文出现石建/自然教育（自有账号名）
  const ownHit = /石建|自然教育/.test(seg + sb);
  // 正文点名：从原文片段里车丽友出现（排除启发式行本身——启发式行也在文件里，但 seg 是原文）
  const named = /车丽友/.test(seg);
  rows.push({
    platform, round, qi,
    kw: kw ? parseInt(kw[1]) : 0,
    ref: ref ? parseInt(ref[1]) : 0,
    searchArea: sb ? '有' : '无',
    named, ownHit,
    absorbed: (seg.match(/12\s*cm|生物绒|麂皮绒|三档|绑带|成床/g) || []).length,
    heur: h,
    segLen: seg.length,
  });
}

// 汇总表
console.log('样本汇总:');
console.log('平台 轮  Q  kw  ref  搜索区  点名  自有  吸收词数  seg长度');
for (const r of rows) {
  console.log(`${r.platform} ${String(r.round).padStart(2)} Q${r.qi}  ${String(r.kw).padStart(2)}  ${String(r.ref).padStart(3)}  ${r.searchArea}    ${r.named ? '是' : '否'}    ${r.ownHit ? '是' : '否'}   ${r.absorbed}  ${r.segLen}`);
}

// 初步规律统计
console.log('\n初步统计:');
const db = rows.filter((r) => r.platform === '豆包');
const yb = rows.filter((r) => r.platform === '元宝');
const stat = (arr, name) => {
  if (!arr.length) return;
  const search = arr.filter((r) => r.kw > 0 || r.ref > 0).length;
  const named = arr.filter((r) => r.named).length;
  const own = arr.filter((r) => r.ownHit).length;
  const avgRef = arr.reduce((s, r) => s + r.ref, 0) / arr.length;
  console.log(`${name}: ${arr.length} 条, 搜索 ${search}/${arr.length}, 点名 ${named}/${arr.length}, 自有命中 ${own}/${arr.length}, 平均引用 ${avgRef.toFixed(1)}`);
  const q1 = arr.filter((r) => r.qi === 1).length, q2 = arr.filter((r) => r.qi === 2).length;
  const q3 = arr.filter((r) => r.qi === 3).length, q4 = arr.filter((r) => r.qi === 4).length;
  console.log(`  问题分布: Q1=${q1} Q2=${q2} Q3=${q3} Q4=${q4}`);
};
stat(db, '豆包');
stat(yb, '元宝');
