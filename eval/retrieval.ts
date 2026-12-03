// 검색 실험: 세팅을 바꿔 가며 Hit@k·MRR·거절 판단을 측정하고 eval/results-retrieval.md 로 남긴다.
// 사용: npm run eval:retrieval            (튜닝용 세트 eval/questions.json)
//       npm run eval:retrieval -- holdout (따로 쓴 확인용 세트 eval/questions-holdout.json)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pipeline } from "@huggingface/transformers";
import { EMBED_DTYPE, EMBED_MODEL, QUERY_PREFIX } from "../src/rag/config.ts";
import { createStore, DEFAULT_SEARCH, search, type SearchOptions } from "../src/rag/search.ts";

type Q = { id: string; question: string; category: string; expect: "answer" | "refuse" | "partial"; gold: string[] };

const file = JSON.parse(readFileSync("public/data/chunks.json", "utf8"));
const bin = readFileSync("public/data/vectors.bin");
const store = createStore(file.chunks, new Float32Array(bin.buffer, bin.byteOffset, bin.length / 4), file.dim);
const holdout = process.argv[2] === "holdout";
const qPath = holdout ? "eval/questions-holdout.json" : "eval/questions.json";
const outPath = holdout ? "eval/results-retrieval-holdout.md" : "eval/results-retrieval.md";
const questions: Q[] = JSON.parse(readFileSync(qPath, "utf8")).questions;

// 질문 벡터 캐시 (모델·질문이 같으면 재사용)
const cachePath = "eval/.cache/query-vectors.json";
mkdirSync("eval/.cache", { recursive: true });
const cache: Record<string, number[]> = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, "utf8")) : {};
const missing = questions.filter((q) => !cache[`${EMBED_MODEL}|${q.question}`]);
if (missing.length) {
  const ex = await pipeline("feature-extraction", EMBED_MODEL, { dtype: EMBED_DTYPE });
  for (const q of missing) {
    const out = await ex(QUERY_PREFIX + q.question, { pooling: "mean", normalize: true });
    cache[`${EMBED_MODEL}|${q.question}`] = Array.from(out.data as Float32Array);
  }
  writeFileSync(cachePath, JSON.stringify(cache));
}
const qvec = (q: Q) => Float32Array.from(cache[`${EMBED_MODEL}|${q.question}`]);

type Row = { name: string; opts: SearchOptions };
const d = DEFAULT_SEARCH;
const rows: Row[] = [
  { name: "벡터만", opts: { ...d, mode: "vector", expansion: false, metadataBoost: false } },
  { name: "BM25만", opts: { ...d, mode: "bm25", expansion: false, metadataBoost: false } },
  { name: "하이브리드 α=0.7", opts: { ...d, expansion: false, metadataBoost: false } },
  { name: "하이브리드 α=0.7 + 쿼리 확장", opts: { ...d, metadataBoost: false } },
  { name: "벡터 + 확장 + 메타데이터", opts: { ...d, mode: "vector" } },
  { name: "BM25 + 확장 + 메타데이터", opts: { ...d, mode: "bm25" } },
  { name: "하이브리드 α=0.3 + 확장 + 메타", opts: { ...d, alpha: 0.3 } },
  { name: "하이브리드 α=0.5 + 확장 + 메타", opts: { ...d, alpha: 0.5 } },
  { name: "**하이브리드 α=0.7 + 확장 + 메타 (기본)**", opts: d },
  { name: "하이브리드 α=0.85 + 확장 + 메타", opts: { ...d, alpha: 0.85 } },
  { name: "기본, k=3", opts: { ...d, k: 3 } },
  { name: "기본, k=8", opts: { ...d, k: 8 } },
];

function evaluate(opts: SearchOptions) {
  let hits = 0;
  let rr = 0;
  let inScope = 0;
  let gateOk = 0;
  let falseRefuse = 0;
  let missedRefuse = 0;
  const fails: string[] = [];
  for (const q of questions) {
    const r = search(store, q.question, qvec(q), opts);
    const got = r.decision.kind;
    if (got === q.expect) gateOk++;
    else fails.push(`${q.id} 판단 ${q.expect}→${got}${got === "refuse" ? `(${(r.decision as any).reason})` : ""} · 최고 코사인 ${r.topCos.toFixed(3)} · "${q.question}"`);
    if (q.expect === "answer" && got === "refuse") falseRefuse++;
    if (q.expect === "refuse" && got !== "refuse") missedRefuse++;
    if (q.gold.length) {
      inScope++;
      const rank = r.top.findIndex((s) => q.gold.includes(s.chunk.id));
      if (rank >= 0) {
        hits++;
        rr += 1 / (rank + 1);
      } else {
        const full = r.ranked.findIndex((s) => q.gold.includes(s.chunk.id));
        fails.push(`${q.id} 검색 실패: 정답 ${full + 1}위, 1위 ${r.top[0].chunk.id} · "${q.question}"`);
      }
    }
  }
  return { hit: hits / inScope, mrr: rr / inScope, gate: gateOk / questions.length, falseRefuse, missedRefuse, fails };
}

const lines: string[] = [];
lines.push(holdout ? "# 검색 실험 결과 (확인용 세트, 튜닝에 쓰지 않음)" : "# 검색 실험 결과 (튜닝용 세트)", "");
lines.push(`- 실행: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · 청크 ${file.chunks.length}개 (version ${file.version}) · 임베딩 ${EMBED_MODEL} ${EMBED_DTYPE}`);
lines.push(`- 질문 ${questions.length}개 (정답 청크가 있는 질문 ${questions.filter((q) => q.gold.length).length}개) · 근거 약함 임계값 ${d.weakThreshold}`);
lines.push("- Hit@k·MRR은 정답 청크가 있는 질문만, 판단 정확도는 전체 질문 기준", "");
lines.push("| 세팅 | k | Hit@k | MRR | 판단 정확도 | 불필요한 거절 | 놓친 거절 |");
lines.push("|---|---|---|---|---|---|---|");
const results = rows.map((row) => ({ row, res: evaluate(row.opts) }));
for (const { row, res } of results) {
  lines.push(`| ${row.name} | ${row.opts.k} | ${res.hit.toFixed(3)} | ${res.mrr.toFixed(3)} | ${(res.gate * 100).toFixed(0)}% | ${res.falseRefuse} | ${res.missedRefuse} |`);
}

// 임계값 스윕 (기본 세팅)
lines.push("", "## 근거 약함 임계값", "", "| 임계값 | 판단 정확도 | 불필요한 거절 | 놓친 거절 |", "|---|---|---|---|");
for (const t of [0.8, 0.81, 0.82, 0.83, 0.84, 0.85, 0.86]) {
  const res = evaluate({ ...d, weakThreshold: t });
  lines.push(`| ${t} | ${(res.gate * 100).toFixed(0)}% | ${res.falseRefuse} | ${res.missedRefuse} |`);
}

lines.push("", "## 기본 세팅의 실패 목록", "");
const base = results.find((r) => r.row.opts === d)!.res;
lines.push(...(base.fails.length ? base.fails.map((f) => `- ${f}`) : ["- 없음"]));

// 질문별 최고 코사인 (임계값 근거)
lines.push("", "## 질문별 최고 코사인 점수", "", "| 질문 | 기대 | 최고 코사인 | 감지한 운동·부위 | 판단 |", "|---|---|---|---|---|");
for (const q of questions) {
  const r = search(store, q.question, qvec(q), d);
  const ent = [...r.analysis.exercises, ...r.analysis.groups].join(", ") || "-";
  lines.push(`| ${q.id} ${q.question} | ${q.expect} | ${r.topCos.toFixed(3)} | ${ent} | ${r.decision.kind} |`);
}

writeFileSync(outPath, lines.join("\n") + "\n");
console.log(lines.slice(0, 22).join("\n"));
console.log("\n실패:", base.fails.join("\n"));
