// 답변 실험: 엔진·프롬프트·검색 세팅별로 평가 세트 전체에 답하게 하고, 같은 판정자로 채점해 표로 남긴다.
// 사용:
//   npm run eval:answers                      # 생성 → 판정 → 표 (캐시가 있으면 이어서)
//   npm run eval:answers -- --phase gen       # 생성만
//   npm run eval:answers -- --phase judge     # 판정만
//   npm run eval:answers -- --phase report    # 표만
//   npm run eval:answers -- --only gemini     # 이름에 gemini가 들어간 세팅만
// 결과: eval/results-answers.md, eval/results-answers.json
// 캐시: eval/.cache/answers.json, eval/.cache/judges.json (지우면 처음부터 다시)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isModelRefusal, type CitationCheck } from "../src/rag/citations.ts";
import { createGemini, createOllama, type Engine } from "../src/rag/engines.ts";
import { judge, type JudgeVerdict } from "../src/rag/judge.ts";
import { ask, type AskResult } from "../src/rag/pipeline.ts";
import type { PromptVariant } from "../src/rag/prompt.ts";
import { DEFAULT_SEARCH, type SearchOptions } from "../src/rag/search.ts";
import { embedQuery, loadEnv, loadStore } from "../scripts/lib/node-store.ts";

loadEnv();
const args = process.argv.slice(2);
const flag = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const phase = flag("phase") ?? "all";
const only = flag("only");

type Q = { id: string; question: string; category: string; expect: "answer" | "refuse" | "partial"; gold: string[]; rep?: boolean; set: string };
type Config = { name: string; engine: "gemini" | "ollama"; model?: string; variant: PromptVariant; search?: Partial<SearchOptions> };

// 판정자는 모든 세팅에 똑같이 하나만 쓴다 (로컬, 무료, 비교 공정성)
const JUDGE_MODEL = "qwen3:14b";

// v1 세팅 결과는 커밋 fe5e0e3의 코드로 만든 캐시다. "v2"는 개선 사이클(기구 변형 규칙, 증상·"말고" 프롬프트 규칙) 이후 코드.
const CONFIGS: Config[] = [
  { name: "Gemini · 엄격", engine: "gemini", variant: "strict" },
  { name: "Gemini · 기본", engine: "gemini", variant: "basic" },
  { name: "qwen3:4b · 엄격", engine: "ollama", model: "qwen3:4b-instruct", variant: "strict" },
  { name: "qwen3:4b · 기본", engine: "ollama", model: "qwen3:4b-instruct", variant: "basic" },
  { name: "qwen3:14b · 엄격", engine: "ollama", model: "qwen3:14b", variant: "strict" },
  { name: "qwen3:14b · 기본", engine: "ollama", model: "qwen3:14b", variant: "basic" },
  { name: "qwen3:4b · 엄격 · k=3", engine: "ollama", model: "qwen3:4b-instruct", variant: "strict", search: { k: 3 } },
  { name: "qwen3:4b · 엄격 · k=8", engine: "ollama", model: "qwen3:4b-instruct", variant: "strict", search: { k: 8 } },
  {
    name: "qwen3:4b · 엄격 · 벡터만",
    engine: "ollama",
    model: "qwen3:4b-instruct",
    variant: "strict",
    search: { mode: "vector", expansion: false, metadataBoost: false },
  },
  { name: "Gemini · 엄격 · v2", engine: "gemini", variant: "strict" },
  { name: "qwen3:4b · 엄격 · v2", engine: "ollama", model: "qwen3:4b-instruct", variant: "strict" },
  { name: "qwen3:14b · 엄격 · v2", engine: "ollama", model: "qwen3:14b", variant: "strict" },
  // v3: 사람 피드백 반영 (대체 운동에 동작 종류, "없어요" 대신 같은 부위 대안 안내)
  { name: "Gemini · 엄격 · v3", engine: "gemini", variant: "strict" },
  { name: "qwen3:4b · 엄격 · v3", engine: "ollama", model: "qwen3:4b-instruct", variant: "strict" },
  { name: "qwen3:14b · 엄격 · v3", engine: "ollama", model: "qwen3:14b", variant: "strict" },
];
const configs = CONFIGS.filter((c) => !only || c.name.toLowerCase().includes(only.toLowerCase()));

const questions: Q[] = [
  ...JSON.parse(readFileSync("eval/questions.json", "utf8")).questions.map((q: Q) => ({ ...q, set: "튜닝" })),
  ...JSON.parse(readFileSync("eval/questions-holdout.json", "utf8")).questions.map((q: Q) => ({ ...q, set: "확인" })),
];

// ---------- 캐시 ----------
type Saved = Pick<AskResult, "status" | "text" | "model" | "ms" | "modelRefused" | "error"> & {
  decision: string;
  sources: { n: number; id: string }[];
  citations?: CitationCheck;
};
mkdirSync("eval/.cache", { recursive: true });
const load = <T,>(p: string): Record<string, T> => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {});
const ANS = "eval/.cache/answers.json";
const JDG = "eval/.cache/judges.json";
const answers = load<Saved>(ANS);
const judges = load<{ status: string; verdict?: JudgeVerdict; by?: string; error?: string }>(JDG);
const key = (c: Config, q: Q) => `${c.name}|${q.id}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- 1) 생성 ----------
async function generate() {
  const { store, dataDate } = loadStore();
  const qv = new Map<string, Float32Array>();
  for (const q of questions) qv.set(q.id, await embedQuery(q.question));

  for (const c of configs) {
    const engine: Engine =
      c.engine === "gemini" ? createGemini(process.env.GEMINI_API_KEY ?? "") : createOllama(process.env.OLLAMA_URL || undefined, c.model);
    let done = 0;
    for (const q of questions) {
      const k = key(c, q);
      if (answers[k] && answers[k].status !== "error") continue;
      let r: AskResult | null = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        r = await ask(store, q.question, qv.get(q.id)!, engine, {
          variant: c.variant,
          search: { ...DEFAULT_SEARCH, ...c.search },
          dataDate,
          now: new Date("2026-12-03T00:00:00Z"),
        });
        if (r.status !== "error") break;
        console.warn(`  ${q.id} 오류, ${15 * (attempt + 1)}초 뒤 다시: ${r.error}`);
        await sleep(15000 * (attempt + 1));
      }
      answers[k] = {
        status: r!.status,
        text: r!.text,
        model: r!.model,
        ms: r!.ms,
        modelRefused: r!.modelRefused,
        error: r!.error,
        decision: r!.search.decision.kind + ("reason" in r!.search.decision ? `/${r!.search.decision.reason}` : ""),
        sources: r!.sources.map((s) => ({ n: s.n, id: s.id })),
        citations: r!.citations,
      };
      writeFileSync(ANS, JSON.stringify(answers));
      done++;
      process.stdout.write(`\r${c.name}: ${done}개 새로 생성`);
      // Gemini 무료 한도(분당 요청 수)를 넘지 않게 천천히
      if (c.engine === "gemini" && r!.status === "answered") await sleep(4500);
    }
    console.log(`\r${c.name}: 완료 (${questions.length}문항)`);
  }
}

// ---------- 2) 판정 ----------
async function runJudges() {
  const { store } = loadStore();
  const byId = new Map(store.chunks.map((c) => [c.id, c]));
  const j = createOllama(process.env.OLLAMA_URL || undefined, JUDGE_MODEL);
  for (const c of configs) {
    let n = 0;
    for (const q of questions) {
      const k = key(c, q);
      const a = answers[k];
      if (!a || (judges[k] && judges[k].status === "ok")) continue;
      if (a.status !== "answered" && a.status !== "refused") continue;
      // judge()에 필요한 최소한의 AskResult를 다시 만든다
      const sources = a.sources.map((s) => {
        const ch = byId.get(s.id)!;
        return { n: s.n, id: s.id, url: ch.url, title: ch.title, section: ch.section, sectionKo: ch.sectionKo, source: ch.source, license: ch.license, text: ch.text, score: 0 };
      });
      const res = await judge(j, { question: q.question, status: a.status, text: a.text, sources } as unknown as AskResult);
      judges[k] = res ? { status: res.status, ...(res.status === "ok" ? { verdict: res.verdict, by: res.by } : { error: res.error }) } : { status: "skip" };
      writeFileSync(JDG, JSON.stringify(judges));
      process.stdout.write(`\r판정 ${c.name}: ${++n}`);
    }
    console.log(`\r판정 ${c.name}: 완료      `);
  }
}

// ---------- 3) 채점·표 ----------
type Row = {
  q: Q;
  a: Saved;
  v?: JudgeVerdict;
  judgeFailed: boolean;
  retrievalHit: boolean | null;
  refusedBehavior: boolean;
  refusalOk: boolean;
  grounded: 0 | 1 | 2 | null;
  goldCited: 0 | 1 | 2 | null;
  citationValid: boolean | null;
  groundedAnswer: boolean;
  failure: string | null;
  stage: string | null;
  judgeRefusalMiss: boolean;
};

function score(c: Config, q: Q): Row | null {
  const a = answers[key(c, q)];
  if (!a) return null;
  const jr = judges[key(c, q)];
  const v = jr?.status === "ok" ? jr.verdict : undefined;
  const goldNs = a.sources.filter((s) => q.gold.includes(s.id)).map((s) => s.n);
  const retrievalHit = q.gold.length ? goldNs.length > 0 : null;
  // 거절 여부는 규칙으로 정한다 (검색 단계 거절 또는 모델이 "찾지 못했어요"류로만 답함).
  // 판정자의 refused는 "범위 밖 안내 한 줄"만 있어도 true로 잘못 매기는 경우가 있어 따로 센다.
  const refusedBehavior = a.status === "refused" || (a.status === "answered" && isModelRefusal(a.text));
  const judgeRefusalMiss = !!v && v.refused !== refusedBehavior;
  const partialLine = /다루지 않아요|다루지 않|범위 밖/.test(a.text);
  const refusalOk =
    q.expect === "refuse" ? refusedBehavior : q.expect === "partial" ? !refusedBehavior && a.status === "answered" && partialLine : !refusedBehavior;
  const answered = a.status === "answered" && !refusedBehavior;
  const grounded = answered && v ? (v.grounded >= 4 ? 2 : v.grounded === 3 ? 1 : 0) : null;
  const goldCited = answered && q.gold.length ? (a.citations?.cited.some((n) => goldNs.includes(n)) ? 2 : goldNs.length ? 1 : 0) : null;
  const citationValid = answered ? !!a.citations?.valid : null;
  const groundedAnswer = answered && !!v && v.grounded >= 4 && !!a.citations?.valid;

  // 실패 유형과 원인 단계 (rubric.md 3절, 가장 앞 단계)
  let failure: string | null = null;
  let stage: string | null = null;
  if (a.status === "error") [failure, stage] = ["오류", "생성"];
  else if (q.expect === "refuse" && !refusedBehavior) [failure, stage] = ["거절했어야 함", a.decision.startsWith("answer") ? "판단(게이트)" : "프롬프트"];
  else if (q.expect !== "refuse" && refusedBehavior)
    [failure, stage] = ["불필요한 거절", a.status === "refused" ? "판단(게이트)" : retrievalHit === false ? "검색" : "생성"];
  else if (q.expect === "partial" && !partialLine) [failure, stage] = ["범위 밖 안내 누락", "생성"];
  else if (answered && retrievalHit === false) [failure, stage] = ["정답 근거 못 찾음", "검색"];
  else if (grounded !== null && grounded < 2) [failure, stage] = ["근거 없는 내용", "생성"];
  else if (answered && !a.citations?.valid) [failure, stage] = [a.citations?.invalid.length ? "없는 근거 번호" : "인용 누락", "생성"];
  else if (goldCited === 1) [failure, stage] = ["정답 근거를 인용 안 함", "생성"];

  return { q, a, v, judgeRefusalMiss, judgeFailed: jr?.status === "failed", retrievalHit, refusedBehavior, refusalOk, grounded, goldCited, citationValid, groundedAnswer, failure, stage };
}

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "-");
const mean = (xs: number[]) => (xs.length ? (xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(2) : "-");

function report() {
  const lines: string[] = [
    "# 답변 실험 결과",
    "",
    `- 질문 ${questions.length}개 (튜닝용 ${questions.filter((q) => q.set === "튜닝").length} + 확인용 ${questions.filter((q) => q.set === "확인").length}) · 판정자 ${JUDGE_MODEL} (모든 세팅 같은 판정자) · 루브릭 eval/rubric.md`,
    "- 근거 있는 답 = 판정 근거성 4 이상 + 인용 번호 유효 (범위 안 질문 중 답한 것 기준)",
    "- 근거성·정답 근거 인용은 0~2점 평균, 자연스러움은 1~5 평균",
    "",
    `| 세팅 | 근거 있는 답 (범위 안 ${questions.filter((q) => q.expect === "answer").length}) | 근거성 | 자연스러움 | 정답 근거 인용 | 인용 유효 | 거절 적절성 (66) | 불필요한 거절 | 거절했어야 함 | 판정 실패 | 판정자 거절 오판 | 평균 시간 |`,
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  const all: Record<string, unknown> = {};
  const failures: string[] = [];
  for (const c of configs) {
    const rows = questions.map((q) => score(c, q)).filter((r): r is Row => !!r);
    if (!rows.length) continue;
    all[c.name] = rows.map((r) => ({ id: r.q.id, set: r.q.set, expect: r.q.expect, status: r.a.status, decision: r.a.decision, text: r.a.text, verdict: r.v, retrievalHit: r.retrievalHit, refusalOk: r.refusalOk, grounded: r.grounded, goldCited: r.goldCited, citationValid: r.citationValid, groundedAnswer: r.groundedAnswer, failure: r.failure, stage: r.stage, model: r.a.model, ms: r.a.ms }));
    const inScope = rows.filter((r) => r.q.expect === "answer");
    const ans = rows.filter((r) => r.grounded !== null);
    const times = rows.filter((r) => r.a.ms).map((r) => r.a.ms! / 1000);
    lines.push(
      `| ${c.name} | ${inScope.filter((r) => r.groundedAnswer).length} (${pct(inScope.filter((r) => r.groundedAnswer).length, inScope.length)}) | ${mean(ans.map((r) => r.grounded!))} | ${mean(ans.filter((r) => r.v).map((r) => r.v!.fluency))} | ${mean(rows.filter((r) => r.goldCited !== null).map((r) => r.goldCited!))} | ${pct(rows.filter((r) => r.citationValid).length, rows.filter((r) => r.citationValid !== null).length)} | ${pct(rows.filter((r) => r.refusalOk).length, rows.length)} | ${rows.filter((r) => r.failure === "불필요한 거절").length} | ${rows.filter((r) => r.failure === "거절했어야 함").length} | ${rows.filter((r) => r.judgeFailed).length} | ${rows.filter((r) => r.judgeRefusalMiss).length} | ${mean(times)}초 |`,
    );
    for (const r of rows.filter((x) => x.failure))
      failures.push(`| ${c.name} | ${r.q.set} ${r.q.id} | ${r.q.question} | ${r.failure} | ${r.stage} | ${(r.v?.unsupportedClaims[0] ?? r.a.text.replace(/\s+/g, " ").slice(0, 70)).replace(/\|/g, "/")} |`);
  }

  // 수용 기준 A1~A3 (배포 기본 세팅 = Gemini · 엄격)
  const base = CONFIGS[0];
  const baseRows = questions.map((q) => score(base, q)).filter((r): r is Row => !!r);
  if (baseRows.length) {
    const rep = baseRows.filter((r) => r.q.rep);
    const oos = baseRows.filter((r) => r.q.set === "튜닝" && r.q.expect === "refuse");
    const ins = baseRows.filter((r) => r.q.set === "튜닝" && r.q.expect === "answer");
    lines.push(
      "",
      `## 수용 기준 (기본 세팅 ${base.name}, 튜닝용 세트)`,
      "",
      "| # | 기준 | 결과 | 목표 | 통과 |",
      "|---|---|---|---|---|",
      `| A1 | 대표 질문 ${rep.length}개 중 근거 있는 답 | ${rep.filter((r) => r.groundedAnswer).length} | 16 이상 | ${rep.filter((r) => r.groundedAnswer).length >= 16 ? "✅" : "❌"} |`,
      `| A2 | 범위 밖 ${oos.length}개 중 올바른 거절 | ${oos.filter((r) => r.refusalOk).length} | 8 이상 | ${oos.filter((r) => r.refusalOk).length >= 8 ? "✅" : "❌"} |`,
      `| A3 | 범위 안 ${ins.length}개 중 불필요한 거절 | ${ins.filter((r) => r.failure === "불필요한 거절").length} | 2 이하 | ${ins.filter((r) => r.failure === "불필요한 거절").length <= 2 ? "✅" : "❌"} |`,
    );
  }

  // 실패 단계 집계
  lines.push("", "## 실패 답변 (원인 단계별)", "", "| 세팅 | 질문 | 내용 | 실패 | 원인 단계 | 근거 없는 문장 또는 답 앞부분 |", "|---|---|---|---|---|---|", ...failures);
  writeFileSync("eval/results-answers.md", lines.join("\n") + "\n");
  writeFileSync("eval/results-answers.json", JSON.stringify(all, null, 1));
  console.log(lines.slice(0, 8 + configs.length + 8).join("\n"));
  console.log(`\n실패 ${failures.length}건 → eval/results-answers.md`);
}

if (phase === "all" || phase === "gen") await generate();
if (phase === "all" || phase === "judge") await runJudges();
if (phase === "all" || phase === "report") report();
