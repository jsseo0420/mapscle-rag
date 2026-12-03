// 청크를 브라우저와 같은 모델로 미리 임베딩해 정적 벡터 파일을 만든다.
// 출력: public/data/vectors.bin (Float32, L2 정규화, chunks.json 순서와 같음)
//       public/data/chunks.json 에 model·dim·version 기록
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pipeline } from "@huggingface/transformers";
import { EMBED_DTYPE, EMBED_MODEL, PASSAGE_PREFIX } from "../src/rag/config.ts";

const file = JSON.parse(readFileSync("public/data/chunks.json", "utf8"));
const chunks: { id: string; text: string }[] = file.chunks;

const extractor = await pipeline("feature-extraction", EMBED_MODEL, { dtype: EMBED_DTYPE });

const BATCH = 16;
let dim = 0;
const parts: Float32Array[] = [];
const t0 = Date.now();
for (let i = 0; i < chunks.length; i += BATCH) {
  const batch = chunks.slice(i, i + BATCH).map((c) => PASSAGE_PREFIX + c.text);
  const out = await extractor(batch, { pooling: "mean", normalize: true });
  dim = out.dims[1];
  parts.push(out.data as Float32Array);
  process.stdout.write(`\r${Math.min(i + BATCH, chunks.length)}/${chunks.length}`);
}
const all = new Float32Array(chunks.length * dim);
let off = 0;
for (const p of parts) {
  all.set(p, off);
  off += p.length;
}
const buf = Buffer.from(all.buffer);
writeFileSync("public/data/vectors.bin", buf);

const version = createHash("sha256")
  .update(buf)
  .update(JSON.stringify(chunks))
  .digest("hex")
  .slice(0, 10);
writeFileSync(
  "public/data/chunks.json",
  JSON.stringify({ ...file, version, model: EMBED_MODEL, dtype: EMBED_DTYPE, dim }, null, 1) + "\n",
);
console.log(`\n벡터 ${chunks.length}×${dim}, ${(buf.length / 1024).toFixed(0)}KB, ${((Date.now() - t0) / 1000).toFixed(1)}초, version ${version}`);
