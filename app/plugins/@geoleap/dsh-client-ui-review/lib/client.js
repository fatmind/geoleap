// GEOLeap 把关面板插件 v1.3（按 session 绑定）：
//   1. conversation.view「把关意见」tab —— 轮询本会话 work/gatekeeper/<sessionId>/index.json，
//      直接渲染 turn 列表（最新在顶、默认展开、历史折叠），无外层折叠头
//   2. conversation.input.right「分流发送」按钮 —— 读当前草稿，剪掉 === 裁判 段后走第一方提交链
//   3. conversation.composer.dock 横幅 —— 显示被扣留的裁判段
// 全部 additive（replaceRisk: none），不替换任何官方 UI。
window.__ModuleLoader__.load({
	id: "@geoleap/dsh-client-ui-review",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		window.__cerr = [];
		var _ce = console.error;
		console.error = function () { window.__cerr.push("E:" + Array.from(arguments).map(String).join(" ").slice(0, 300)); _ce.apply(console, arguments); };
		var react = require("react");
		var jsx = require("react/jsx-runtime");

		// 扣留段的极简共享 store
		var heldStore = { text: "", listeners: [] };
		function setHeld(t) {
			heldStore.text = t;
			heldStore.listeners.forEach(function (fn) { fn(t); });
		}

		var dim = { color: "#888", fontSize: 12 };
		var panelStyle = { border: "1px solid #d0d0d0", borderRadius: 8, padding: "8px 12px", margin: 8, background: "#fafafa" };
		var headerStyle = { display: "flex", justifyContent: "space-between", fontWeight: 600, padding: "2px 0", cursor: "pointer" };
		var preStyle = { whiteSpace: "pre-wrap", background: "#fff", border: "1px solid #eee", borderRadius: 6, padding: 8, maxHeight: 300, overflow: "auto" };
		var btnStyle = { padding: "2px 8px", cursor: "pointer", fontSize: 12 };
		var heldStyle = { margin: "0 12px 8px", padding: "4px 8px", background: "#fff7e0", border: "1px solid #e8d48b", borderRadius: 6, fontSize: 13 };

		function splitReply(text) {
			var m = text.split("\n=== 裁判\n");
			var head = m[0];
			var judge = m.slice(1).join("\n=== 裁判\n");
			var figIdx = head.indexOf("\n=== 图\n");
			var fig = "";
			if (figIdx >= 0) {
				fig = head.slice(figIdx);
				head = head.slice(0, figIdx);
			} else if (judge.indexOf("\n=== 图\n") >= 0) {
				var r2 = judge.split("\n=== 图\n");
				fig = "\n=== 图\n" + r2.slice(1).join("\n=== 图\n");
				judge = r2[0];
			}
			return { head: head, judge: judge, fig: fig };
		}

	// ── 面板：把关意见（多轮列表，无外层折叠头，直接展示 turn 列表） ──
	// 按 session 绑定：轮询 work/gatekeeper/<sessionId>/index.json（turn 从新到旧，
	// 由 run_gatekeeper.mjs 重建），逐条读 direction.md / error.md。
	// 最新一轮默认在最上面且展开，历史轮次默认折叠；点标题切换展开。
	function ReviewPanel(props) {
		var sessionId = props.sessionId;
		var st = react.useState({ entries: null, texts: {}, pending: true, empty: false });
		var info = st[0], set = st[1];
		var openTurnSt = react.useState(-1);
		var openTurn = openTurnSt[0], setOpenTurn = openTurnSt[1];
		var knownSt = react.useState(null);
		react.useEffect(function () {
			if (!sessionId) return;
			var stop = false;
			var textCache = {}; // file+updatedAt -> 内容，避免重复读
			async function tick() {
				try {
					var base = '/Users/shijian/dev/open/geoleap/work/gatekeeper/' + sessionId + '/';
					var r = await ctx.remote.workspaceFiles.read(sessionId, base + 'index.json', {}, undefined);
					if (stop) return;
					var entries = null;
					if (r && r.ok) {
						try {
							entries = JSON.parse(r.value.text);
							if (!Array.isArray(entries) || !entries.length) entries = null;
						} catch (e) { entries = null; }
					}
					if (!entries) { set(function () { return { entries: null, texts: {}, pending: false, empty: true }; }); return; }
					// 逐条读正文（只读缓存没有的）
					var texts = {};
					for (var i = 0; i < entries.length; i++) {
						var en = entries[i];
						var ck = en.file + ":" + en.updatedAt;
						if (textCache[ck] !== undefined) { texts[en.turn] = textCache[ck]; continue; }
						try {
							var rr = await ctx.remote.workspaceFiles.read(sessionId, base + en.file, {}, undefined);
							if (rr && rr.ok) { texts[en.turn] = rr.value.text; textCache[ck] = rr.value.text; }
							else texts[en.turn] = "（读取失败：" + ((rr && rr.error && rr.error.message) || "unknown") + "）";
						} catch (e2) { texts[en.turn] = "（读取失败：" + String((e2 && e2.message) || e2) + "）"; }
					}
					if (stop) return;
					var newest = entries[0].turn;
					set(function (prev) {
						var next = { entries: entries, texts: Object.assign({}, prev.texts, texts), pending: false, empty: false };
						return next;
					});
					// 新一轮出现时自动展开最新、收起旧的（knownSt 只用于判断“新出现”）
					if (knownSt[0] !== newest) {
						knownSt[1](newest);
						setOpenTurn(newest);
					}
				} catch (e) {
					if (!stop) set(function () { return { entries: null, texts: {}, pending: false, empty: true }; });
				}
			}
			tick();
			var t = setInterval(tick, 3000);
			return function () { stop = true; clearInterval(t); };
		}, [sessionId]);
		function fmtTime(iso) {
			try { var d = new Date(iso); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); } catch (e) { return ""; }
		}
		function pad2(n) { return (n < 10 ? "0" : "") + n; }
		function summary(text) {
			var m = String(text || "").match(/判断[：:]\s*([^\n]{0,24})/);
			return m ? m[1].trim() : "";
		}
		var body;
		if (!sessionId) body = jsx.jsx("div", { style: dim, children: "没有进行中的会话" });
		else if (info.pending) body = jsx.jsx("div", { style: dim, children: "读取中…" });
		else if (info.empty) body = jsx.jsx("div", { style: dim, children: "本会话暂无把关意见（本轮还没有触发把关，或把关进行中）" });
		else {
			body = jsx.jsx("div", { children: info.entries.map(function (en, idx) {
				var text = info.texts[en.turn] || "";
				var isOpen = openTurn === en.turn;
				var headLabel = "turn-" + en.turn + (en.error ? " · 把关失败" : (summary(text) ? " · 判断：" + summary(text) : "")) + (en.updatedAt ? " · " + fmtTime(en.updatedAt) : "");
				return jsx.jsxs("div", { style: { borderBottom: "1px solid #eee", padding: "4px 0" }, children: [
					jsx.jsxs("div", { style: headerStyle, onClick: function () { setOpenTurn(isOpen ? -1 : en.turn); }, children: [
						jsx.jsx("span", { style: en.error ? { color: "#b26a00", fontWeight: 600, fontSize: 13 } : { fontWeight: 600, fontSize: 13 }, children: (isOpen ? "▾ " : "▸ ") + headLabel }),
						idx === 0 ? jsx.jsx("span", { style: { color: "#2e7d32", fontSize: 11 }, children: "最新" }) : null,
					] }),
					isOpen ? jsx.jsx("pre", { style: preStyle, children: text }) : null,
				] }, en.turn);
			}) });
		}
		return jsx.jsx("div", { style: panelStyle, children: body });
		}

		// ── 分流发送按钮（input.right，additive） ─────────────────────
		function SplitButton(props) {
			var inputActions = props.inputActions;
			var useInput = props.useInput;
			var busySt = react.useState(false);
			var sending = busySt[0], setSending = busySt[1];
			var inputState = useInput(function (s) { return s; });
			function onClick() {
				var L = window.__splitLog = (window.__splitLog || []);
				try {
					L.push("1 click");
					if (sending || !inputActions) { L.push("2 abort guard"); return; }
					var draft = (inputState && inputState.draft) || "";
					L.push("3 draftLen=" + draft.length);
					var parts = splitReply(draft);
					L.push("4 split judge=" + parts.judge.length + " head=" + parts.head.length);
					if (!parts.judge.trim()) { L.push("5 no judge, plain submit"); inputActions.submit(); return; }
					setHeld("已扣留裁判段（未发给 dsh）：" + parts.judge.trim());
					L.push("6 held set");
					inputActions.setDraft(parts.head + parts.fig);
					L.push("7 setDraft ok");
					setTimeout(function () {
						try {
							inputActions.submit();
							L.push("8 submit ok");
						} catch (e) { L.push("8 submit EX: " + e.message); } finally { setSending(false); }
					}, 200);
				} catch (e) { L.push("EX: " + e.message); }
			}
			return jsx.jsx("button", {
				onClick: onClick,
				disabled: sending,
				style: btnStyle,
				title: "把 === 裁判 段剪下来扣留，其余照常发给 dsh",
				children: "分流发送",
			});
		}

		// ── 扣留段横幅（composer.dock，additive） ────────────────────
		function HeldBanner() {
			var st = react.useState(heldStore.text);
			var held = st[0], set = st[1];
			react.useEffect(function () {
				heldStore.listeners.push(set);
				return function () {
					heldStore.listeners = heldStore.listeners.filter(function (fn) { return fn !== set; });
				};
			}, []);
			if (!held) return null;
			return jsx.jsx("div", { style: heldStyle, children: held });
		}

		// ── apply ────────────────────────────────────────────────────
		var ctx;
		function apply(c) {
			ctx = c;
			window.__reviewCtx = c;
			window.__reviewApplied = (window.__reviewApplied || 0) + 1;
			ctx.slots.inject("conversation.view", function () {
				ctx.slots.register(
					{ name: "conversation.view", id: "review", order: 100, label: "把关意见" },
					ReviewPanel,
				);
			});
			ctx.slots.inject("conversation.input.right", function () {
				ctx.slots.register(
					{ name: "conversation.input.right", id: "geoleap-split", order: 0, label: "分流发送" },
					SplitButton,
				);
			});
			ctx.slots.inject("conversation.composer.dock", function () {
				ctx.slots.register(
					{ name: "conversation.composer.dock", id: "geoleap-held", order: 0 },
					HeldBanner,
				);
			});
		}

		exports.apply = apply;
		exports.inject = ["slots", "remote", "remote.workspaceFiles"];
		return module.exports;
	},
});
