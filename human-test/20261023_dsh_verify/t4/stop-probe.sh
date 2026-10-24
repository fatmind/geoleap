#!/bin/bash
IN_DIR="/Users/shijian/dev/open/geoleap/human-test/20261023_dsh_verify/t4"
cat > "$IN_DIR/payload.json"
sleep 30   # 模拟把关一直不落盘，超过 hook timeout(5s)
exit 0
