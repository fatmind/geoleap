// graph v1 = graph.json 的内容 + 布局坐标（坐标只给渲染用，不进 graph.json）
window.GRAPH_V1 = {
  "version": 1,
  "updated": "2026-10-23",
  "goal": { "text": "让车丽友在豆包、元宝的 AI 搜索里被稳定召回并点名" },
  "focus": {
    "node": "n-yuanbao-title-fit",
    "why": "元宝的差距已查清是标题不贴真实搜索词，适配成本最低、见效最快"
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
      "status": "doing",
      "summary": "单变量验证：词形态→分发→进池；D+2 播放仍个位数则抖音中后段关闭",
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
      "status": "blocked",
      "summary": "卡住原因：池位被全国测评矩阵占据，零互动账号挤不进；等图文车道数据再定",
      "pre": ["n-r1"]
    },
    "n-yuanbao-title-fit": {
      "title": "元宝「标题即词」适配",
      "status": "doing",
      "summary": "标题贴元宝真实搜索词的命中域造，不是被屏蔽、是词不对",
      "pre": ["n-r1"],
      "notes": "plan/notes/n-yuanbao-title-fit.md"
    },
    "n-mp-lane": {
      "title": "公众号车道（元宝可达）",
      "status": "doing",
      "summary": "人肉验证元宝池里公众号 6 条、可达；发元宝实测文",
      "serves": ["n-yuanbao-title-fit"]
    },
    "n-ecom-lane": {
      "title": "轮4 电商车道布局",
      "status": "open",
      "summary": "轮4 池子是淘宝种草页×5 + 京东榜单×3，我们完全没布局",
      "pre": ["n-mp-lane"]
    }
  }
};

// col = 列（从左到右），row = 列内行号（支持小数做垂直居中）
// 布局原则：父子相邻（每条边只跨一列，无交叉无绕圈）
window.LAYOUT_V1 = {
  "$goal":               { "col": 0, "row": 1.75 },
  "n-r1":                { "col": 1, "row": 0.5 },
  "n-doubao-entry":      { "col": 1, "row": 3.0 },
  "n-yuanbao-title-fit": { "col": 2, "row": 0 },
  "n-mid-rounds":        { "col": 2, "row": 1 },
  "n-a1-retitle":        { "col": 2, "row": 2.5 },
  "n-a2-drop":           { "col": 2, "row": 3.5 },
  "n-mp-lane":           { "col": 3, "row": 0 },
  "n-ecom-lane":         { "col": 4, "row": 0 }
};
