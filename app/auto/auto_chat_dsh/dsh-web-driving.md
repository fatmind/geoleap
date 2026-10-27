# dsh web 界面自动操作经验（webclaw3 / CDP）

用浏览器自动化驱动 `http://127.0.0.1:3080/`（dsh web）做端到端测试的实操沉淀。
两条通道：**webclaw3 relay**（`http://127.0.0.1:3459/api/call`，POST `{op,params}`）和
**CDP 兜底**（`http://127.0.0.1:3456`，能力等价，页面无响应时用它）。
前置：webclaw3 扩展在线（`curl http://127.0.0.1:3459/api/status`），CDP 服务 online（`curl http://127.0.0.1:3456/health`）。

## 发一条消息并等回复（核心流程）

1. **开任务分组 + 开 tab**：
   ```sh
   curl -s -X POST http://127.0.0.1:3459/api/call -d '{"op":"group.create","params":{"name":"dsh-e2e"}}'
   # 返回 groupId；开 tab（会额外冒出一个 about:blank 的空 tab，按 id 关掉）
   curl -s -X POST http://127.0.0.1:3459/api/call -d '{"op":"tab.create","params":{"url":"http://127.0.0.1:3080/","active":true,"groupId":<gid>}}'
   curl -s -X POST http://127.0.0.1:3459/api/call -d '{"op":"tab.close","params":{"tabId":<blankId>}}'
   ```
2. **找 CDP target**：`tab.list` 拿 tabId ≠ CDP targetId。同 URL 会有多个 target（用户自己也开着 3080），
   先给自己的 tab 打标记再区分：
   ```js
   // relay page.eval 打标记
   window.__e2e_mine=1; "set"
   // 再对每个 target 问 window.__e2e_mine === 1 ? "MINE" : "other"
   ```
3. **输入消息**：输入框是 React contenteditable（`.uV2eYG_input`），`execCommand("insertText")` 能进去
   （直接改 textContent / 赋值插不进 React 状态）。插入后 `textContent` 立即读是空的（异步渲染），
   别用它判断，等 1~2 秒后用 CDP `aria-tree` 确认文本在树里。
4. **发送**：CDP `POST /click-aria?target=<id>` body `{"role":"button","name":"发送消息"}`。
   relay 没有 click-aria；CDP 的 click 是真实事件路径，React 能吃到。
5. **等回复完成**：不要盯 UI（「深度求索中」会挂很久）。看后端产物：
   - `app/dsh-home/sessions/<cwd-slug>/session-<uuid>/session.v4.jsonl.zstd` 里出现本 turn 的 `turn/end`；
   - 或 hook 链路产物 `work/discuss/<sid>/turn-<N>/round.md` 落盘（推荐，直接就是要验证的东西）。

## 截图自查

- relay 的 `page.screenshot` op 实测一直超时，**用 CDP**：`curl "http://127.0.0.1:3456/screenshot?target=<id>" -o x.png`。
- 返回的是**裸 PNG 字节**，不是 JSON（别拿 JSON.parse 去解）。
- tab 在后台时 `Page.captureScreenshot` 会超时（Chrome 不渲染后台 tab）。先激活再截：
  ```sh
  curl "http://127.0.0.1:9222/json/activate/<targetId>"   # Chrome 调试端口把 tab 拉到前台
  ```

## 页面状态检查（不截图的替代）

`document.body.innerText` 全文搜关键字比截图快：面板标题、条目头（`▾ turn-3`）、判断行都能搜。
注意转义：把 JS 代码放进 relay 的 `code` 参数时用 `node -e 'JSON.stringify(code)'` 生成，手拼容易错。

## 坑清单

- **CDP 包装服务的 /eval 和 /clickAt 吃裸 body**：`POST /eval` 直接放 JS 表达式（引号包裹的 JSON 字符串会被当字符串字面量求值，原样返回），`POST /clickAt` 直接放 CSS 选择器。要放 JSON 的只有 `/click-aria`、`/type-aria`。
- **点击发送按钮以 DOM click 为准**：`clickAt` 按坐标点 `button[aria-label="发送消息"]` 实测没触发提交（页面无反应），`el.click()` 一次就发出。click-aria 的 ref 每次快照会重排，跨请求复用 ref 会点错元素。
- **改输入框内容优先 type-aria**：`execCommand("insertText")` 写进 DOM 后点发送不生效（React 状态没拿到文本）；`type-aria` 带真实键盘事件，会追加到现有内容后面，重复跑会出现多份同文。
- **扩展闪断**：relay 偶发 `Extension disconnected`，等几秒重试即可；CDP 通道独立，flash 时仍可用。
- **后台 tab eval 超时**：relay `page.eval` 对非激活 tab 可能 30s 超时——先激活 tab（见上）或改走 CDP。
- **React tab 点击**：`[role=tab]` 用 `.click()` 或 `dispatchEvent(new MouseEvent("click",{bubbles:true}))` 都能切。
- **面板内部折叠头**：onClick 在父 div 上，点子 span 会冒泡触发；按 textContent 前缀（`▸ turn-2`）找 span 再点。
- **同 URL 多 tab**：用户自己可能开着 3080，必须用标记区分，绝不能按 URL 猜 target。
- **新会话**：点 `.hHd-Xa_newSession`（aria-label 新建会话）；模型已预选 deepseek-v4-flash，无需手动选。
- **dsh 重启后**：页面要 location.reload() 重新拉插件；session 列表是持久化的，重启不丢。

## 一轮测试的验收点

1. `work/discuss/<sid>/turn-<N>/round.md`：开头是「## 人类输入」「## dsh 输出」两个四反引号代码块，内容完整（结尾和 UI 上的回复一致）。
2. `work/gatekeeper/<sid>/turn-<N>/direction.md` 落盘，`index.json` 里该 turn 排最前。
3. 面板「把关意见」tab：新条目 3s 内出现、最新在顶展开带「最新」徽标、历史折叠。
