// GEOLeap 验证插件 v0.5（client 半）：
//   1. conversation.view「把关意见」tab —— 轮询 work/gatekeeper/latest/direction.md，折叠展示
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

		// ── 面板：把关意见 ────────────────────────────────────────────
		function ReviewPanel(props) {
			var sessionId = props.sessionId;
			var st = react.useState({ text: "", err: "", pending: true });
			var info = st[0], set = st[1];
			var openSt = react.useState(true);
			var open = openSt[0], setOpen = openSt[1];
			react.useEffect(function () {
				if (!sessionId) return;
				var stop = false;
				async function tick() {
					try {
						var r = await ctx.remote.workspaceFiles.read(sessionId, '/Users/shijian/dev/open/geoleap/human-test/20261023_dsh_verify/web-plugin/work/work/gatekeeper/latest/direction.md', {}, undefined);
						if (!r || !r.ok) { if (!stop) set({ text: "", err: (r && r.error && r.error.message) || "read failed", pending: false }); return; }
						if (!stop) set({ text: r.value.text, err: "", pending: false });
					} catch (e) {
						if (!stop) set({ text: "", err: String((e && e.message) || e), pending: false });
					}
				}
				tick();
				var t = setInterval(tick, 3000);
				return function () { stop = true; clearInterval(t); };
			}, [sessionId]);
			var body;
			if (!sessionId) body = jsx.jsx("div", { style: dim, children: "没有进行中的会话" });
			else if (info.pending) body = jsx.jsx("div", { style: dim, children: "读取中…" });
			else if (info.err) body = jsx.jsx("div", { style: dim, children: "暂无把关意见（沙箱 direction.md 不存在或不可读）" });
			else body = jsx.jsx("pre", { style: preStyle, children: info.text });
			return jsx.jsxs("div", { style: panelStyle, children: [
				jsx.jsxs("div", {
					style: headerStyle,
					onClick: function () { setOpen(!open); },
					children: [
						jsx.jsx("span", { children: (open ? "▾ " : "▸ ") + "把关意见" }),
						jsx.jsx("span", { style: dim, children: "每 3s 轮询 direction.md（验证沙箱）" }),
					],
				}),
				open ? body : jsx.jsx("div", { style: dim, children: "（已折叠，点标题展开）" }),
			] });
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
