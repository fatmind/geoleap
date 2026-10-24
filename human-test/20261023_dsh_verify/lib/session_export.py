#!/usr/bin/env python3
"""会话日志导出器（T4 按轮导出 + T6b 读取轨迹）。

用法: session_export.py <session.v4.jsonl.zstd 或已解压的 .jsonl> [输出目录]
输出:
  <outdir>/rounds/turn_<n>_output.md      该轮 dsh 输出原文（text 块拼接）
  <outdir>/rounds/turn_<n>_user.md        该轮人给的消息原文
  <outdir>/rounds/turn_<n>_files.json     该轮写过/读过哪些文件
  <outdir>/read_log.jsonl                 全会话读文件轨迹（T6b）
  <outdir>/summary.json                   轮次/事件统计
"""
import json, sys, os, subprocess

def open_text(path):
    if path.endswith(".zstd"):
        return subprocess.run(["/opt/homebrew/bin/zstd", "-dc", path],
                              capture_output=True, check=True).stdout.decode()
    return open(path, encoding="utf-8").read()

def is_write(name):
    n = name.lower()
    return "write" in n or "edit" in n or "str_replace" in n

def is_read(name):
    n = name.lower()
    return n.startswith("read") or n in ("view", "cat", "open")

def tool_paths(args):
    """从工具参数里尽量提取目标路径。"""
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except json.JSONDecodeError:
            return []
    if not isinstance(args, dict):
        return []
    out = []
    for k in ("file_path", "path", "filePath", "notebook_path"):
        v = args.get(k)
        if isinstance(v, str):
            out.append(v)
    return out

def main(src, outdir):
    events = []
    for line in open_text(src).splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            events.append(json.loads(line))
        except json.JSONDecodeError:
            pass

    rounds = {}          # turn -> {"output": [...], "user": [...], "wrote": [], "read": []}
    read_log = []
    cwd = None
    cur_turn = 0
    pending_user = []    # turn/start 之前到达的用户消息，归属即将开始的轮

    def slot(turn):
        return rounds.setdefault(turn, {"output": [], "user": [], "wrote": [], "read": []})

    for e in events:
        t = e.get("type")
        d = e.get("data", {})
        if t == "session":
            cwd = e.get("cwd")
            continue
        if not isinstance(d, dict):
            continue
        if t == "turn/start":
            cur_turn = d.get("turn", cur_turn + 1)
            for m in pending_user:
                slot(cur_turn)["user"].append(m)
            pending_user = []
        elif t == "user/message":
            if d.get("source", {}).get("kind") != "user":
                continue
            texts = [b.get("text", "") for b in d.get("content", [])
                     if isinstance(b, dict) and b.get("type") == "text"]
            msg = "\n\n---\n\n".join(x for x in texts if x.strip())
            if cur_turn == 0:
                pending_user.append(msg)
            else:
                slot(cur_turn)["user"].append(msg)
        elif t == "assistant/message":
            for b in d.get("message", {}).get("content", []):
                if isinstance(b, dict) and b.get("type") == "text" and b.get("text", "").strip():
                    slot(d.get("turn", cur_turn))["output"].append(b["text"])
        elif t == "tool/call":
            name = d.get("name") or ""
            paths = tool_paths(d.get("arguments"))
            turn = d.get("turn", cur_turn)
            if is_write(name):
                slot(turn)["wrote"] += paths
            elif is_read(name):
                slot(turn)["read"] += paths
                for p in paths:
                    read_log.append(json.dumps({"turn": turn, "tool": name,
                                                "path": p, "time": e.get("time")},
                                               ensure_ascii=False))

    os.makedirs(os.path.join(outdir, "rounds"), exist_ok=True)
    for turn in sorted(rounds):
        r = rounds[turn]
        with open(f"{outdir}/rounds/turn_{turn}_output.md", "w") as f:
            f.write("\n\n---\n\n".join(r["output"]))
        with open(f"{outdir}/rounds/turn_{turn}_user.md", "w") as f:
            f.write("\n\n---\n\n".join(r["user"]))
        with open(f"{outdir}/rounds/turn_{turn}_files.json", "w") as f:
            json.dump({"wrote": r["wrote"], "read": r["read"]}, f, ensure_ascii=False, indent=2)
    with open(f"{outdir}/read_log.jsonl", "w") as f:
        f.write("\n".join(read_log) + ("\n" if read_log else ""))
    summary = {"cwd": cwd, "turns": sorted(rounds), "events": len(events),
               "read_calls": len(read_log)}
    with open(f"{outdir}/summary.json", "w") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
    print(json.dumps(summary, ensure_ascii=False))

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ".")
