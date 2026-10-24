#!/bin/sh
# 沙箱启动封装：DSH_HOME 指向本验证目录的 home，凭证从 home/.credentials.yaml 注入。
# 用法：run-dsh.sh <profile> [其余参数原样传给 dsh]
ROOT="/Users/shijian/dev/open/geoleap/human-test/20261023_dsh_verify"
export DSH_HOME="$ROOT/home"
export DSH_PERMISSION_MODE="danger-full-access"
KEY=$(sed -n 's/^ZIJIE_TOKENPLAN_API_KEY:[[:space:]]*//p' "$DSH_HOME/.credentials.yaml")
export ZIJIE_TOKENPLAN_API_KEY="$KEY"
exec node "$DSH_HOME/profiles/gate/node_modules/@deepseek-ai/dsh/lib/bin.js" --profile "$@"
