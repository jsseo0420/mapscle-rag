// Node 스크립트용: 청크·벡터를 읽고 질문을 임베딩한다. 브라우저 쪽은 src/app에서 따로 불러온다.
import { readFileSync } from "node:fs";
import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { EMBED_DTYPE, EMBED_MODEL, QUERY_PREFIX } from "../../src/rag/config.ts";
import { createStore, type Store } from "../../src/rag/search.ts";

export function loadStore(): { store: Store; dataDate: string; version: string } {
  const file = JSON.parse(readFileSync("public/data/chunks.json", "utf8"));
  const bin = readFileSync("public/data/vectors.bin");
  const store = createStore(file.chunks, new Float32Array(bin.buffer, bin.byteOffset, bin.length / 4), file.dim);
  const snap = JSON.parse(readFileSync("data/source/mapscle.json", "utf8"));
  return { store, dataDate: snap.snapshotDate, version: file.version };
}

let extractor: FeatureExtractionPipeline | null = null;
export async function embedQuery(q: string): Promise<Float32Array> {
  extractor ??= (await pipeline("feature-extraction", EMBED_MODEL, { dtype: EMBED_DTYPE })) as FeatureExtractionPipeline;
  const out = await extractor(QUERY_PREFIX + q, { pooling: "mean", normalize: true });
  return out.data as Float32Array;
}

/** .env.local이 있으면 읽는다 (커밋하지 않는 파일) */
export function loadEnv() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* 없으면 그냥 넘어감 */
  }
}
