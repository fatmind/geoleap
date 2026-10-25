# GEOLeap

English · [中文](README.zh.md)

This repo tests two things at once.

**1. The business.** Making a brand the natural recommendation in AI answers. People rarely ask "which brand is best" — they describe a scene and a problem first. So the work is to publish content that actually solves those problems, and let the brand show up as a reasonable choice inside the answer. The current target: get Doubao (豆包) and Yuanbao (元宝) to recommend Cheliyou neck pillows when someone describes an uncomfortable second row in a MPV.

**2. The method.** Working with an AI on that business surfaced three problems: it can't see the whole picture, it can't overturn its own conclusions, and it learns slowly. So the project organises everything on a plan graph, and puts an independent model (the "gatekeeper") in front of every round of output before it reaches the human — then measures whether that model can approach human judgement through nothing but human feedback.

What lives here is design docs, the plan graph, and real experiment records. There is no runnable product code yet: the automation plugins under `app/` are not built.

## Four roles

| Who | What they do |
|---|---|
| Human | Gives feedback, approves graph proposals, decides what's next |
| dsh | Does the work, maintains the plan graph (graph edits go through a written proposal first) |
| Gatekeeper | A separate process running another model. Before output reaches the human it judges the round: pass / fail, why, and how to fix |
| Scorer | A third model from a different family. Compares what the gatekeeper said with what the human said |

## How one round runs

1. The human asks for something, or reacts to the last round.
2. dsh works. Any graph change is written as a proposal under `plan/brief/` and waits for approval.
3. Interception: an id is created, dsh's output is written verbatim to `work/discuss/<id>/round.md`, and the gatekeeper is started to write `work/gatekeeper/<id>/direction.md`.
4. Only after that file exists is anything shown to the human. The gatekeeper's opinion appears as a collapsed panel — it never enters dsh's session context.
5. The human replies in three mandatory parts:
   ```
   <judgement on this round, written before reading the gatekeeper>
   === 裁判
   <right / wrong / partly: one line why>   <- goes to the gatekeeper only
   === 图
   <approve / reject / amend the proposal>  <- required when a graph change was proposed
   ```
6. Parts one and three go to dsh; the 裁判 part is appended to `direction.md` and never shown to dsh. The scorer then writes `work/scorer/<id>/score.md`.
7. The feedback lands in the graph through a proposal, and the next round starts.

## Three layers, three jobs

- **`plan/graph.json`** — goals and state. Every node states its `aim` (goal plus acceptance criteria, confirmed by the human), its `status`, and a `summary` of the current result, with numbers when there are numbers. Node numbering expresses hierarchy. Only two relations exist: `drill` (break this down further) and `grow` (something new that appeared while working on it).
- **`plan/notes/`** — the detailed conclusion for a node, written as conclusion → supporting instance → side findings → pointer to the raw lab record. Key claims are backed by the raw snippet from the same test run.
- **`lab/cheliyou/<seq>/`** — the experiments and the raw evidence, one directory per node number. Each round is recorded in the order it actually happened: input question → thinking → answer. If the original recording is gone, the file says it is missing rather than reconstructing it.

The chain back is `graph → notes → lab`. The three layers do not copy each other.

## Repository layout

```
AGENTS.md                Read first: who may write where, how graph edits work
goal/                    Three final design docs (business case / collaboration & graph / node content rules)
plan/graph.json          The plan graph, current version only
plan/graph.html          Visual rendering of the graph
plan/notes/              Detailed per-node conclusions
plan/versions/           One snapshot per approved version
plan/brief/              Graph change proposals waiting for approval
lab/cheliyou/            Experiment records and raw evidence
work/discuss|gatekeeper|scorer/   Rounds, gatekeeper judgements, scores
human-idea/ human-test/  The human's own ideas and mechanism tests (T0–T11)
.archive/                Superseded v0/v1 designs
```

## Where it stands

Per `plan/graph.json` (version 11, updated 2026-10-25): n-2 has completed citation-source observation and publishing tests on both products. Doubao citations lean toward Douyin videos, low-follower content can be cited, but current content cannot be recalled reliably. Yuanbao uses more fragmented channels; low-follower content can be cited, WeChat and Toutiao articles have recall instances, content published on 什么值得买 was not recalled, and owned content can be classified as marketing or low-authority material. Current focus: n-4, recall mechanisms and stability. Marketing classification remains a separate problem under n-3-1.

## Open problems

- The automation under `app/` is not built. The three mechanisms it needs — intercepting output, showing the gatekeeper panel outside the agent context, and splitting the input — were each verified as working with the web plugin route under `human-test/20261023_dsh_verify/`.
- How the gatekeeper adjusts itself from human feedback (section 5.1 of the collaboration doc). This is the most important unsolved piece of the design.

## Docs

- [goal/rsi_business_idea_v3.md](goal/rsi_business_idea_v3.md) — why this business, the hypothesis, the long-term principles
- [goal/plan_graph_design_v3.md](goal/plan_graph_design_v3.md) — roles, read/write permissions, graph structure, change process
- [goal/plan_node_content_requirements_v3.md](goal/plan_node_content_requirements_v3.md) — how graph, notes and lab are written and reviewed
