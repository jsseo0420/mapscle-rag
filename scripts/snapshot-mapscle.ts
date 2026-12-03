// MAPSCLE 원본 앱의 도감 데이터를 읽어 JSON 스냅샷으로 고정한다.
// 원본 앱(mainquest1-health)은 읽기만 하고 절대 고치지 않는다.
// 사용: MAPSCLE_DIR=<원본 앱 경로> npm run data:snapshot
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dir = process.env.MAPSCLE_DIR ?? "D:/AI-Agent/mainquest1-health";
const eq = await import(pathToFileURL(resolve(dir, "data/equipment.ts")).href);
const mu = await import(pathToFileURL(resolve(dir, "data/muscles.ts")).href);

const equipment = eq.equipmentList.map((e: Record<string, unknown>) => ({
  slug: e.slug,
  nameKo: e.nameKo,
  nameEn: e.nameEn,
  type: e.type,
  primaryMuscles: e.primaryMuscles,
  secondaryMuscles: e.secondaryMuscles,
  steps: e.steps,
  cautions: e.cautions,
  tips: e.tips,
}));

const out = {
  source: "MAPSCLE data/equipment.ts, data/muscles.ts",
  baseUrl: "https://ai-agent-mainquest1-health.vercel.app",
  snapshotDate: new Date().toISOString().slice(0, 10),
  muscleGroups: mu.muscleGroups,
  muscles: mu.muscles,
  equipmentTypes: eq.equipmentTypes,
  equipment,
};
writeFileSync("data/source/mapscle.json", JSON.stringify(out, null, 2) + "\n");
console.log(`운동 ${equipment.length}개, 근육 ${mu.muscles.length}개 저장`);
