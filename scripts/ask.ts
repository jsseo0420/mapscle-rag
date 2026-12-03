// 터미널에서 질문 하나를 끝까지 돌려 보는 도구.
// 사용: npm run ask -- "랫풀다운 자세 알려 줘" [--engine gemini|ollama|none] [--model qwen3:4b] [--strict]
import { createGemini, createOllama, OLLAMA_DEFAULT, type Engine } from "../src/rag/engines.ts";
import { ask } from "../src/rag/pipeline.ts";
import { embedQuery, loadEnv, loadStore } from "./lib/node-store.ts";

loadEnv();
const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const question = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")).join(" ") || "랫풀다운 자세 알려 줘";
const engineId = flag("engine") ?? "ollama";
const strict = args.includes("--strict");

let engine: Engine | null = null;
if (engineId === "gemini") engine = createGemini(process.env.GEMINI_API_KEY ?? "");
else if (engineId === "ollama") engine = createOllama(process.env.OLLAMA_URL ?? OLLAMA_DEFAULT.url, flag("model") ?? OLLAMA_DEFAULT.model);

const { store, dataDate } = loadStore();
const qv = await embedQuery(question);

// Ctrl+C로 생성을 멈출 수 있다 (취소 동작 확인용)
const ac = new AbortController();
process.on("SIGINT", () => ac.abort());

console.log(`\n질문: ${question}\n엔진: ${engine?.label ?? "없음(근거만 보기)"}${strict ? " · 엄격 인용" : ""}\n`);
const r = await ask(store, question, qv, engine, {
  variant: strict ? "strict" : "basic",
  dataDate,
  signal: ac.signal,
  onToken: (t) => process.stdout.write(t),
});

const a = r.search.analysis;
console.log(`\n\n--- 상태: ${r.status}${r.error ? ` (${r.error})` : ""}`);
console.log(`판단: ${r.search.decision.kind}${"reason" in r.search.decision ? `/${r.search.decision.reason}` : ""} · 운동 ${a.exercises.join(",") || "-"} · 부위 ${a.groups.join(",") || "-"} · 의도 ${a.sections.join(",") || "-"} · 최고 코사인 ${r.search.topCos.toFixed(3)}`);
if (r.refusal) console.log(`안내: ${r.refusal.title} — ${r.refusal.message}`);
for (const s of r.sources) console.log(`[${s.n}] ${s.title} · ${s.sectionKo}  ${s.url}  (${s.id}, ${s.score.toFixed(3)})`);
if (r.citations) console.log(`인용: ${r.citations.cited.join(",") || "없음"} · 유효 ${r.citations.valid} · 잘못된 번호 ${r.citations.invalid.join(",") || "없음"}`);
if (r.ms) console.log(`모델 ${r.model}, ${(r.ms / 1000).toFixed(1)}초`);
