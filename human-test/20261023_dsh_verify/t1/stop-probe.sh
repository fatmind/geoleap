#!/bin/bash
# T1 探针：Stop 事件时 (1) 原样dump stdin payload (2) 记录阻塞前后时间戳并睡20秒
# (3) 从 transcript_path 解析最后一轮 assistant 文本，验证 Stop 时刻拿不拿得到完整输出原文
IN_DIR="/Users/shijian/dev/open/geoleap/human-test/20261023_dsh_verify/t1"
cat > "$IN_DIR/payload.json"
date +%s.%N > "$IN_DIR/block_start.ts"
sleep 20
date +%s.%N > "$IN_DIR/block_end.ts"
python3 - "$IN_DIR" <<'PYEOF'
import json, sys, os
in_dir = sys.argv[1]
p = json.load(open(os.path.join(in_dir, "payload.json")))
out = {"hook_event_name": p.get("hook_event_name"), "keys": sorted(p.keys()),
       "transcript_path": p.get("transcript_path"), "stop_hook_active": p.get("stop_hook_active")}
tp = p.get("transcript_path")
sess = p.get("session_id")
if tp and os.path.exists(tp):
    src = tp
elif sess:
    import glob, subprocess
    hits = glob.glob(f"/Users/shijian/dev/open/geoleap/human-test/20261023_dsh_verify/home/sessions/*/{sess}/session.v4.jsonl.zstd")
    if hits:
        src = None
        raw = subprocess.run(["/opt/homebrew/bin/zstd", "-dc", hits[0]], capture_output=True).stdout.decode()
        os.makedirs(os.path.join(in_dir, "from_session"), exist_ok=True)
        open(os.path.join(in_dir, "from_session", "transcript.jsonl"), "w").write(raw)
        tp = hits[0]
        texts = []
        for line in raw.splitlines():
            try: e = json.loads(line)
            except Exception: continue
            if e.get("type") == "assistant/message":
                for b in e.get("data", {}).get("message", {}).get("content", []):
                    if isinstance(b, dict) and b.get("type") == "text" and b.get("text","").strip():
                        texts.append(b["text"])
        out["transcript_exists"] = True
        out["source"] = "session_file"
        out["assistant_text_count"] = len(texts)
        out["last_assistant_text"] = texts[-1] if texts else None
        json.dump(out, open(os.path.join(in_dir, "stop_probe_result.json"), "w"), ensure_ascii=False, indent=2)
        sys.exit(0)
    else:
        out["transcript_exists"] = False
        out["session_file_found"] = False
        json.dump(out, open(os.path.join(in_dir, "stop_probe_result.json"), "w"), ensure_ascii=False, indent=2)
        sys.exit(0)
else:
    out["transcript_exists"] = False
    json.dump(out, open(os.path.join(in_dir, "stop_probe_result.json"), "w"), ensure_ascii=False, indent=2)
    sys.exit(0)
if tp and os.path.exists(tp):
    texts = []
    with open(tp) as f:
        for line in f:
            try: e = json.loads(line)
            except Exception: continue
            if e.get("type") == "assistant":
                msg = e.get("message", {})
                for b in msg.get("content", []):
                    if isinstance(b, dict) and b.get("type") == "text" and b.get("text","").strip():
                        texts.append(b["text"])
    out["transcript_exists"] = True
    out["assistant_text_count"] = len(texts)
    out["last_assistant_text"] = texts[-1] if texts else None
else:
    out["transcript_exists"] = False
json.dump(out, open(os.path.join(in_dir, "stop_probe_result.json"), "w"), ensure_ascii=False, indent=2)
PYEOF
exit 0
