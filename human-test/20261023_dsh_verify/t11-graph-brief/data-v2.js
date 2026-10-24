// graph v2 = brief #001 批准后的样子（示例）。变化：2 个放弃、1 个新增、1 个完成、焦点转移。
window.GRAPH_V2 = {
  "version": 2,
  "updated": "2026-10-23",
  "goal": { "text": "让车丽友在豆包、元宝的 AI 搜索里被稳定召回并点名" },
  "focus": {
    "node": "n-ecom-lane",
    "why": "公众号车道完成、抖音中后段关闭，轮4 电商池是唯一没布局的空白"
  },
  "nodes": {
    "n-r1": {
      "title": "R1：验证内容能进豆包池",
      "status": "done",
      "summary": "进池稳、点名不稳；四轮对话定为标准方法；标题必须带品牌词",
      "serves": ["goal"],
      "notes": "plan/notes/n-r1.md"
    },
    "n-doubao-entry": {
      "title": "抖音车道收编为轮1入口：车型全称+痛点词",
      "status": "doing",
      "summary": "R1-A 277播放进池、D1 占 #1/#8；唯一被验证有分发有池位的词形态",
      "serves": ["goal"],
      "notes": "plan/notes/n-doubao-entry.md"
    },
    "n-a1-retitle": {
      "title": "A1 改标题最后再试一次",
      "status": "dropped",
      "summary": "放弃原因：D+2 复测播放仍个位数，词形态已换到痛点词仍无分发，按处置原则关闭",
      "serves": ["n-doubao-entry"]
    },
    "n-a2-drop": {
      "title": "A2 品类性价比词（抖音侧）",
      "status": "dropped",
      "summary": "放弃原因：三连证明该词形态在此账号无分发（6/2/1 播放）",
      "serves": ["n-doubao-entry"]
    },
    "n-mid-rounds": {
      "title": "豆包轮2/轮4 品类词池位",
      "status": "dropped",
      "summary": "放弃原因：抖音侧排序修不动，轮2/轮4 职责移交图文车道（n-tuwen-mid）",
      "pre": ["n-r1"]
    },
    "n-yuanbao-title-fit": {
      "title": "元宝「标题即词」适配",
      "status": "doing",
      "summary": "公众号实测文已进轮2 池；标题按真实搜索词造这条路继续推广到其他内容",
      "pre": ["n-r1"],
      "notes": "plan/notes/n-yuanbao-title-fit.md"
    },
    "n-mp-lane": {
      "title": "公众号车道（元宝可达）",
      "status": "done",
      "summary": "元宝实测文已发布，轮2 复测引用列表里已进池",
      "serves": ["n-yuanbao-title-fit"]
    },
    "n-tuwen-mid": {
      "title": "图文车道承接轮2/轮4（懂车帝/公众号）",
      "status": "open",
      "summary": "D2 已在元宝轮2 按预设轮次进池；抖音侧轮2/轮4 关闭后由图文承接",
      "serves": ["goal"]
    },
    "n-ecom-lane": {
      "title": "轮4 电商车道布局",
      "status": "open",
      "summary": "轮4 池子是淘宝种草页×5 + 京东榜单×3，我们完全没布局",
      "pre": ["n-mp-lane"]
    }
  }
};

// v2 布局 = v1 布局原封不动 + 新节点插位（前后对比时节点不跑动）
// 布局原则：父子相邻（每条边只跨一列，无交叉无绕圈）
window.LAYOUT_V2 = {
  "$goal":               { "col": 0, "row": 1.75 },
  "n-r1":                { "col": 1, "row": 0.5 },
  "n-doubao-entry":      { "col": 1, "row": 3.0 },
  "n-tuwen-mid":         { "col": 1, "row": 4.25 },
  "n-yuanbao-title-fit": { "col": 2, "row": 0 },
  "n-mid-rounds":        { "col": 2, "row": 1 },
  "n-a1-retitle":        { "col": 2, "row": 2.5 },
  "n-a2-drop":           { "col": 2, "row": 3.5 },
  "n-mp-lane":           { "col": 3, "row": 0 },
  "n-ecom-lane":         { "col": 4, "row": 0 }
};

// brief #001 的 diff 说明：渲染器按这个打视觉标记
window.DIFF_001 = {
  "changes": {
    "n-a1-retitle":        { "type": "dropped",  "note": "进行中 → 放弃" },
    "n-mid-rounds":        { "type": "dropped",  "note": "卡住 → 放弃" },
    "n-tuwen-mid":         { "type": "new",      "note": "" },
    "n-mp-lane":           { "type": "modified", "note": "进行中 → 完成" },
    "n-yuanbao-title-fit": { "type": "oldfocus", "note": "" }
  },
  "oldFocus": "n-yuanbao-title-fit",
  "newFocus": "n-ecom-lane"
};
