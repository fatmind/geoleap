#!/bin/bash
IN_DIR="/Users/shijian/dev/open/geoleap/human-test/20261023_dsh_verify/t3"
cat > "$IN_DIR/payload.json"
echo '{"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "permissionDecision": "deny", "permissionDecisionReason": "此消息已被 human_input 插件接管"}}'
exit 0
