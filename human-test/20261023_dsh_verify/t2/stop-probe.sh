#!/bin/bash
# T2 探针：三个候选展示通道同时测
#   a) stderr + exit 0        —— 桥会捕获 stderr 摘要，看它去哪
#   b) stdout JSON additionalContext —— 源码说 Stop 处丢弃，实测确认
#   c) /dev/tty 直写          —— 绕过管道直接写终端，天然不进上下文
IN_DIR="/Users/shijian/dev/open/geoleap/human-test/20261023_dsh_verify/t2"
cat > "$IN_DIR/payload.json"
echo "T2STDERR-$(cat "$IN_DIR/marker.txt" 2>/dev/null || echo nomarker)" >&2
# 通道 c：直写 tty（若无 tty 记录失败原因）
if { echo "T2TTY-$(cat "$IN_DIR/marker.txt" 2>/dev/null || echo nomarker)" > /dev/tty; } 2>> "$IN_DIR/tty_err.txt"; then
  echo "tty write ok" > "$IN_DIR/tty_ok.txt"
fi
# 通道 b：additionalContext
echo "{\"additionalContext\": \"T2CTX-$(cat "$IN_DIR/marker.txt" 2>/dev/null || echo nomarker)\"}"
exit 0
