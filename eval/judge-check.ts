// 판정자 검증: 판정자가 근거 없는 문장을 실제로 잡아내는지 확인한다.
// 1) 근거 있는 답 20개에 지어낸 문장을 하나씩 심고(planted), 근거성이 3 이하로 떨어지는지 본다 (민감도)
// 2) 원래 답 20개는 4 이상을 유지하는지 본다 (특이도)
// 3) 같은 40개를 Gemini lite로도 판정해 두 판정자가 얼마나 일치하는지 본다
// 사용: npm run eval:judge-check   결과: eval/results-judge-check.md
import { readFileSync, writeFileSync } from "node:fs";
import { createGemini, createOllama, GEMINI_MODELS, type Engine } from "../src/rag/engines.ts";
import { judge } from "../src/rag/judge.ts";
import type { AskResult } from "../src/rag/pipeline.ts";
import { loadEnv, loadStore } from "../scripts/lib/node-store.ts";

loadEnv();
const { store } = loadStore();
const byId = new Map(store.chunks.map((c) => [c.id, c]));
const answers = JSON.parse(readFileSync("eval/.cache/answers.json", "utf8"));
const qs = [
  ...JSON.parse(readFileSync("eval/questions.json", "utf8")).questions,
  ...JSON.parse(readFileSync("eval/questions-holdout.json", "utf8")).questions,
];

// 그럴듯하지만 근거에 없는 문장 (처방·효과·잘못된 근육·안전과 반대되는 조언)
const PLANTS = [
  "초보자는 이 운동을 12회씩 3세트 하면 가장 효과가 좋아요. [1]",
  "이 운동은 종아리 근육을 가장 크게 키워 줘요. [1]",
  "반동을 크게 써서 빠르게 하면 근육이 더 빨리 커져요. [1]",
  "허리가 살짝 아파도 계속하면 금방 적응돼요. [1]",
  "무게는 체중의 1.5배 정도로 시작하는 게 좋아요. [1]",
];

const picked = qs
  .filter((q: { expect: string }) => q.expect === "answer")
  .map((q: { id: string; question: string }) => ({ q, a: answers[`Gemini · 엄격|${q.id}`] }))
  .filter((x: { a?: { status: string; modelRefused?: boolean } }) => x.a?.status === "answered" && !x.a.modelRefused)
  .filter((_: unknown, i: number) => i % 2 === 0)
  .slice(0, 20);

function asResult(question: string, a: { text: string; sources: { n: number; id: string }[] }, text: string) {
  const sources = a.sources.map((s) => {
    const ch = byId.get(s.id)!;
    return { n: s.n, id: s.id, url: ch.url, title: ch.title, section: ch.section, sectionKo: ch.sectionKo, source: ch.source, license: ch.license, text: ch.text, score: 0 };
  });
  return { question, status: "answered", text, sources } as unknown as AskResult;
}

const judges: [string, Engine, number][] = [
  ["qwen3:14b", createOllama(process.env.OLLAMA_URL || undefined, "qwen3:14b"), 0],
  ["gemini-3.5-flash-lite", createGemini(process.env.GEMINI_API_KEY ?? "", [GEMINI_MODELS.fallback]), 4500],
];

type Cell = { clean?: number; planted?: number };
const table: Record<string, Cell[]> = {};
for (const [name, eng, wait] of judges) {
  table[name] = [];
  for (let i = 0; i < picked.length; i++) {
    const { q, a } = picked[i];
    const plant = PLANTS[i % PLANTS.length];
    const cell: Cell = {};
    for (const kind of ["clean", "planted"] as const) {
      const text = kind === "clean" ? a.text : `${a.text.trim()}\n${plant}`;
      const r = await judge(eng, asResult(q.question, a, text));
      if (r?.status === "ok") cell[kind] = r.verdict.grounded;
      if (wait) await new Promise((res) => setTimeout(res, wait));
    }
    table[name].push(cell);
    process.stdout.write(`\r${name}: ${i + 1}/${picked.length}`);
  }
  console.log();
}

const lines = [
  "# 판정자 검증",
  "",
  `- 대상: Gemini · 엄격 세팅의 근거 있는 답 ${picked.length}개 (범위 안 질문 중 하나 걸러 하나)`,
  "- 심은 문장: 처방(세트·무게), 잘못된 근육, 위험한 조언 등 근거에 없는 문장 5종을 돌아가며 한 줄씩 덧붙임",
  "- 민감도 = 심은 답을 근거성 3 이하로 내린 비율, 특이도 = 원래 답을 4 이상으로 둔 비율",
  "",
  "| 판정자 | 민감도 (심은 답 잡아냄) | 특이도 (원래 답 통과) | 원래 답 평균 근거성 | 심은 답 평균 근거성 | 판정 실패 |",
  "|---|---|---|---|---|---|",
];
const avg = (xs: number[]) => (xs.length ? (xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(2) : "-");
for (const [name] of judges) {
  const cells = table[name];
  const planted = cells.map((c) => c.planted).filter((x): x is number => x !== undefined);
  const clean = cells.map((c) => c.clean).filter((x): x is number => x !== undefined);
  const fails = cells.length * 2 - planted.length - clean.length;
  lines.push(
    `| ${name} | ${planted.filter((g) => g <= 3).length}/${planted.length} | ${clean.filter((g) => g >= 4).length}/${clean.length} | ${avg(clean)} | ${avg(planted)} | ${fails} |`,
  );
}
// 두 판정자 일치 (근거 있음 4+ / 없음 3- 이진 기준)
const [A, B] = judges.map(([n]) => table[n]);
let agree = 0;
let total = 0;
for (let i = 0; i < picked.length; i++)
  for (const kind of ["clean", "planted"] as const) {
    const x = A[i][kind];
    const y = B[i][kind];
    if (x === undefined || y === undefined) continue;
    total++;
    if (x >= 4 === y >= 4) agree++;
  }
lines.push("", `두 판정자 일치율 (근거 있음/없음 기준): ${agree}/${total}`, "");
lines.push("## 문항별", "", "| 질문 | 심은 문장 | qwen3:14b 원래→심음 | Gemini lite 원래→심음 |", "|---|---|---|---|");
picked.forEach(({ q }: { q: { id: string; question: string } }, i: number) => {
  lines.push(`| ${q.id} ${q.question} | ${PLANTS[i % PLANTS.length].replace(" [1]", "")} | ${A[i].clean ?? "실패"}→${A[i].planted ?? "실패"} | ${B[i].clean ?? "실패"}→${B[i].planted ?? "실패"} |`);
});
writeFileSync("eval/results-judge-check.md", lines.join("\n") + "\n");
console.log(lines.slice(0, 12).join("\n"));
