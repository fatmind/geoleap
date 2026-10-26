// 重建 work/gatekeeper/<sid>/index.json：本会话全部轮次索引，turn 从新到旧。
// gate_stop.mjs（失败时）和 run_gatekeeper.mjs（产出后）共用。
// 每项 {turn, file, error, updatedAt}；file 相对 work/gatekeeper/<sid>/（turn-N/direction.md 或 turn-N/error.md）。
import fs from "node:fs";
import path from "node:path";

export function rebuildGateIndex(PROJECT, sid) {
  if (!sid || !/^[A-Za-z0-9_-]+$/.test(sid)) return;
  try {
    const base = path.join(PROJECT, "work/gatekeeper", sid);
    const entries = [];
    const mtime = (p) => { try { return fs.statSync(p).mtime.toISOString(); } catch { return ""; } };
    for (const name of fs.readdirSync(base)) {
      const m = name.match(/^turn-(\d+)$/);
      if (!m) continue;
      const turnDir = path.join(base, name);
      const dPath = path.join(turnDir, "direction.md");
      const ePath = path.join(turnDir, "error.md");
      if (fs.existsSync(dPath)) entries.push({ turn: Number(m[1]), file: `${name}/direction.md`, error: false, updatedAt: mtime(dPath) });
      else if (fs.existsSync(ePath)) entries.push({ turn: Number(m[1]), file: `${name}/error.md`, error: true, updatedAt: mtime(ePath) });
    }
    entries.sort((a, b) => b.turn - a.turn);
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, "index.json"), JSON.stringify(entries, null, 1));
  } catch {}
}
