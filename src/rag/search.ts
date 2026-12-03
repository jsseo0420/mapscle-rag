// 하이브리드 검색: 코사인(벡터) + BM25(키워드) + 메타데이터 가산점, 그리고 약한 근거 판정.
import { analyze, type Analysis, type OutOfScopeKind } from "./analyze";
import { buildBm25, scoreBm25, type Bm25Index } from "./bm25";
import type { Chunk } from "./types";

export type SearchMode = "vector" | "bm25" | "hybrid";

export type SearchOptions = {
  mode: SearchMode;
  /** 하이브리드에서 코사인 비중 (0~1). 나머지는 BM25 */
  alpha: number;
  k: number;
  /** 쿼리 확장(일상어 사전) 사용 */
  expansion: boolean;
  /** 감지한 운동·섹션·부위 가산점 사용 */
  metadataBoost: boolean;
  /** 이 값보다 최고 코사인이 낮고 운동·부위를 못 찾으면 근거 약함으로 거절 */
  weakThreshold: number;
};

export const DEFAULT_SEARCH: SearchOptions = {
  mode: "hybrid",
  alpha: 0.7,
  k: 5,
  expansion: true,
  metadataBoost: true,
  weakThreshold: 0.83,
};

export type Store = {
  chunks: Chunk[];
  vectors: Float32Array;
  dim: number;
  bm25: Bm25Index;
};

export function createStore(chunks: Chunk[], vectors: Float32Array, dim: number): Store {
  if (vectors.length !== chunks.length * dim) {
    throw new Error(`벡터 크기가 맞지 않아요: ${vectors.length} ≠ ${chunks.length}×${dim}`);
  }
  return { chunks, vectors, dim, bm25: buildBm25(chunks.map((c) => c.text)) };
}

export type Scored = {
  chunk: Chunk;
  cos: number;
  bm25: number;
  cosN: number;
  bm25N: number;
  boost: number;
  score: number;
};

export type Decision =
  | { kind: "answer" }
  | { kind: "partial"; outOfScope: OutOfScopeKind[] }
  | { kind: "refuse"; reason: "out-of-scope" | "pain" | "weak" | "not-found" | "variant"; outOfScope: OutOfScopeKind[] };

export type SearchResult = {
  analysis: Analysis;
  ranked: Scored[];
  top: Scored[];
  topCos: number;
  decision: Decision;
  options: SearchOptions;
};

function minMax(xs: number[]): number[] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of xs) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  const span = hi - lo || 1;
  return xs.map((x) => (x - lo) / span);
}

export function search(
  store: Store,
  query: string,
  queryVector: Float32Array | null,
  opts: SearchOptions = DEFAULT_SEARCH,
): SearchResult {
  const { chunks, vectors, dim } = store;
  const analysis = analyze(query, chunks, opts.expansion);

  const cos = chunks.map((_, i) => {
    if (!queryVector) return 0;
    let d = 0;
    const off = i * dim;
    for (let k = 0; k < dim; k++) d += queryVector[k] * vectors[off + k];
    return d;
  });
  const bm = scoreBm25(store.bm25, analysis.expandedQuery);
  const cosN = minMax(cos);
  const bmN = minMax(bm);

  const ranked: Scored[] = chunks.map((chunk, i) => {
    let base: number;
    if (opts.mode === "vector") base = cosN[i];
    else if (opts.mode === "bm25") base = bmN[i];
    else base = opts.alpha * cosN[i] + (1 - opts.alpha) * bmN[i];

    let boost = 0;
    if (opts.metadataBoost) {
      const a = analysis;
      const exerciseHit = !!chunk.exercise && a.exercises.includes(chunk.exercise);
      const groupHit = !a.exercises.length && a.groups.some((g) => chunk.groups.includes(g));
      const hasEntity = a.exercises.length > 0 || a.groups.length > 0;
      if (exerciseHit) boost += 0.3;
      // 섹션 가산점은 질문에서 찾은 운동·부위와 맞는 청크에만 준다 (다른 부위 목록이 끼어들지 않게)
      if (a.sections.includes(chunk.section) && (!hasEntity || exerciseHit || groupHit)) boost += 0.15;
      // 운동을 특정하지 않은 부위 질문이면 그 부위 청크를 조금 올린다
      if (groupHit) boost += 0.1;
    }
    return { chunk, cos: cos[i], bm25: bm[i], cosN: cosN[i], bm25N: bmN[i], boost, score: base + boost };
  });
  ranked.sort((x, y) => y.score - x.score);

  const topCos = Math.max(...cos);
  const hasEntity = analysis.exercises.length > 0 || analysis.groups.length > 0;
  const oos = analysis.outOfScope;
  let decision: Decision;
  // 운동별 질문(자세·주의·요령·대체·개요)인데 도감 운동을 못 찾으면 자료에 없는 운동으로 본다
  const exerciseIntent = analysis.sections.some((s) => s !== "list");
  if (oos.includes("pain")) decision = { kind: "refuse", reason: "pain", outOfScope: oos };
  // 해부학은 근육 이름이 들어 있어도 범위 밖이다
  else if (oos.includes("anatomy")) decision = { kind: "refuse", reason: "out-of-scope", outOfScope: oos };
  // 범위 밖 단서가 있으면, 운동·부위와 범위 안 의도(자세·주의 등)가 함께 있을 때만 부분 답변
  else if (oos.length && !(hasEntity && analysis.sections.length && !analysis.autoList))
    decision = { kind: "refuse", reason: "out-of-scope", outOfScope: oos };
  else if (oos.length) decision = { kind: "partial", outOfScope: oos };
  // 질문한 기구가 도감 운동과 다르면(바벨 힙쓰러스트 → 도감엔 머신만) 지어내지 않고 안내한다
  else if (analysis.variantMismatch) decision = { kind: "refuse", reason: "variant", outOfScope: [] };
  else if (!hasEntity && exerciseIntent) decision = { kind: "refuse", reason: "not-found", outOfScope: [] };
  else if (!hasEntity && queryVector && topCos < opts.weakThreshold)
    decision = { kind: "refuse", reason: "weak", outOfScope: [] };
  else if (!hasEntity && !queryVector && ranked[0].bm25 === 0)
    decision = { kind: "refuse", reason: "weak", outOfScope: [] };
  else decision = { kind: "answer" };

  return { analysis, ranked, top: ranked.slice(0, opts.k), topCos, decision, options: opts };
}
