// 도감 스냅샷 + 새로 쓴 운동 6개 → 사실 단위 청크(public/data/chunks.json)
// 규칙은 docs/chunk-schema.md 참고.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { SITE_URL } from "../src/rag/config.ts";
import type { Chunk, EquipmentType, Section } from "../src/rag/types.ts";
import { renderExercisePage } from "./lib/exercise-page.ts";

type Exercise = {
  slug: string;
  nameKo: string;
  nameEn: string;
  type: EquipmentType;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  steps: string[];
  cautions: string[];
  tips: string[];
  reference?: { id: string; url: string };
  source: "mapscle" | "fedb";
  url: string;
};

const mapscle = JSON.parse(readFileSync("data/source/mapscle.json", "utf8"));
const extra = JSON.parse(readFileSync("data/extra-exercises.ko.json", "utf8"));
const BASE: string = mapscle.baseUrl;

const muscleName = new Map<string, string>(mapscle.muscles.map((m: any) => [m.id, m.name]));
const muscleGroup = new Map<string, string>(mapscle.muscles.map((m: any) => [m.id, m.group]));
const groupName = new Map<string, string>(mapscle.muscleGroups.map((g: any) => [g.id, g.name]));
const typeName: Record<EquipmentType, string> = { machine: "머신", "free-weight": "프리웨이트", bodyweight: "맨몸" };

const SECTION_KO: Record<Section, string> = {
  overview: "개요",
  steps: "운동 자세",
  cautions: "주의사항",
  tips: "요령",
  alternatives: "대체 운동",
  list: "부위별 운동 목록",
};

const LICENSE = {
  mapscle: "MAPSCLE 자체 저작물",
  fedb: "free-exercise-db(Unlicense) 참고, 한국어로 새로 작성",
  group: "MAPSCLE 도감에서 계산",
};

const exercises: Exercise[] = [
  ...mapscle.equipment.map((e: any) => ({
    ...e,
    source: "mapscle" as const,
    url: `${BASE}/equipment/${e.slug}`,
  })),
  // 새로 쓴 운동의 원문은 이 저장소가 만든 페이지다. 참고한 free-exercise-db 항목은 referenceUrl로 남긴다
  ...extra.exercises.map((e: any) => ({ ...e, source: "fedb" as const, url: `${SITE_URL}/exercises/${e.slug}.html` })),
];

// 동작 종류. 이름의 낱말로 정하고, 위에서부터 먼저 맞는 것을 쓴다 (예: "레그 프레스"는 프레스가 아니라 스쿼트류)
const MOVEMENTS: [RegExp, string][] = [
  [/백 익스텐션|데드리프트|힙 쓰러스트/, "힌지"],
  [/레그 ?레이즈|크런치|플랭크/, "코어"],
  [/카프/, "카프 레이즈"],
  [/레그 프레스|스쿼트|런지/, "스쿼트"],
  [/플라이|크로스오버/, "플라이"],
  [/프레스|푸시업|딥스/, "프레스"],
  [/로우|풀다운|풀업|페이스 풀/, "당기기"],
  [/레이즈/, "레이즈"],
  [/컬/, "컬"],
  [/익스텐션|푸시다운/, "익스텐션"],
  [/슈러그/, "슈러그"],
  [/어브덕션|어덕션/, "다리 벌리기·모으기"],
];
const movementOf = (e: { nameKo: string }) => MOVEMENTS.find(([re]) => re.test(e.nameKo))?.[1] ?? "기타";

const names = (ids: string[]) => ids.map((id) => muscleName.get(id) ?? id).join(", ");
const groupsOf = (ids: string[]) => [...new Set(ids.map((id) => muscleGroup.get(id)!))];
// 받침이 있으면 "을", 없으면 "를"
const eulReul = (w: string) => ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? `${w}을` : `${w}를`);
const numbered = (lines: string[]) => lines.map((l, i) => `${i + 1}) ${l}`).join("\n");

const chunks: Chunk[] = [];

function push(e: Exercise, section: Section, body: string) {
  const muscles = [...e.primaryMuscles, ...e.secondaryMuscles];
  chunks.push({
    id: `${e.source}:${e.slug}#${section}`,
    url: e.url,
    title: e.nameKo,
    section,
    sectionKo: SECTION_KO[section],
    text: `${e.nameKo} · ${SECTION_KO[section]}\n${body}`,
    source: e.source,
    license: LICENSE[e.source],
    exercise: e.slug,
    muscles,
    // 부위 필터는 주동근 기준
    groups: groupsOf(e.primaryMuscles),
    equipmentType: e.type,
    ...(e.reference ? { referenceUrl: e.reference.url } : {}),
  });
}

// 대체 운동: 같은 주동근을 하나 이상 공유하는 다른 운동.
// 첫 번째 주동근이 같으면 먼저, 그다음 동작 종류(프레스/플라이/당기기…)가 같은 운동을 먼저(사용자 피드백 2026-12-03:
// "케이블 크로스오버 대신이면 플라이 위주로"), 점수가 같으면 다른 기구 종류를 먼저 보여 준다(자리가 없을 때 바꾸기 쉽게).
function alternativesOf(e: Exercise): Exercise[] {
  return exercises
    .filter((o) => o.slug !== e.slug && o.primaryMuscles.some((m) => e.primaryMuscles.includes(m)))
    .map((o) => {
      let score = o.primaryMuscles.filter((m) => e.primaryMuscles.includes(m)).length;
      if (o.primaryMuscles[0] === e.primaryMuscles[0]) score += 2;
      if (movementOf(o) === movementOf(e)) score += 1.5;
      if (o.type !== e.type) score += 0.5;
      return { o, score };
    })
    .sort((a, b) => b.score - a.score || a.o.nameKo.localeCompare(b.o.nameKo, "ko"))
    .slice(0, 6)
    .map((x) => x.o);
}

for (const e of exercises) {
  const groups = groupsOf(e.primaryMuscles).map((g) => groupName.get(g)).join(", ");
  push(
    e,
    "overview",
    [
      `영어 이름: ${e.nameEn}`,
      `종류: ${typeName[e.type]}`,
      `동작: ${movementOf(e)}`,
      `주동근(주로 쓰는 근육): ${names(e.primaryMuscles)}`,
      `보조근(함께 쓰는 근육): ${e.secondaryMuscles.length ? names(e.secondaryMuscles) : "없음"}`,
      `운동 부위: ${groups}`,
    ].join("\n"),
  );
  push(e, "steps", numbered(e.steps));
  if (e.cautions.length) push(e, "cautions", e.cautions.map((c) => `- ${c}`).join("\n"));
  if (e.tips.length) push(e, "tips", e.tips.map((t) => `- ${t}`).join("\n"));

  const alts = alternativesOf(e);
  if (alts.length) {
    push(
      e,
      "alternatives",
      `${e.nameKo}(동작: ${movementOf(e)}) 대신 같은 주동근(${names(e.primaryMuscles)})을 쓰는 운동. 동작이 비슷한 운동이 먼저예요:\n` +
        alts
          .map((o) => `- ${o.nameKo} (${typeName[o.type]}, 동작: ${movementOf(o)}, 주동근: ${names(o.primaryMuscles)})`)
          .join("\n"),
    );
  }
}

// 부위별 운동 목록
for (const g of mapscle.muscleGroups as { id: string; name: string }[]) {
  const groupMuscles = mapscle.muscles.filter((m: any) => m.group === g.id).map((m: any) => m.id);
  const primary = exercises.filter((e) => e.primaryMuscles.some((m) => groupMuscles.includes(m)));
  const secondary = exercises.filter(
    (e) => !primary.includes(e) && e.secondaryMuscles.some((m) => groupMuscles.includes(m)),
  );
  const line = (e: Exercise) =>
    `- ${e.nameKo} (${typeName[e.type]}, 주동근: ${names(e.primaryMuscles)})`;
  chunks.push({
    id: `group:${g.id}#list`,
    url: `${BASE}/equipment?group=${g.id}`,
    title: `${g.name} 운동`,
    section: "list",
    sectionKo: SECTION_KO.list,
    text:
      `${g.name} 운동 · ${SECTION_KO.list}\n` +
      `${g.name} 부위 근육: ${names(groupMuscles)}\n` +
      `${eulReul(g.name)} 주로 쓰는 운동:\n${primary.map(line).join("\n")}` +
      (secondary.length
        ? `\n${eulReul(g.name)} 보조로 쓰는 운동:${secondary.map((e) => e.nameKo).join(", ")}`
        : ""),
    source: "group",
    license: LICENSE.group,
    muscles: groupMuscles,
    groups: [g.id],
  });
}

const ids = new Set<string>();
for (const c of chunks) {
  if (ids.has(c.id)) throw new Error(`중복 ID: ${c.id}`);
  ids.add(c.id);
}

// 새로 쓴 운동 원문 페이지
mkdirSync("public/exercises", { recursive: true });
for (const e of exercises.filter((x) => x.source === "fedb")) {
  writeFileSync(
    `public/exercises/${e.slug}.html`,
    renderExercisePage({
      ...e,
      typeKo: typeName[e.type],
      primaryKo: names(e.primaryMuscles),
      secondaryKo: e.secondaryMuscles.length ? names(e.secondaryMuscles) : "없음",
      groupsKo: groupsOf(e.primaryMuscles).map((g) => groupName.get(g)).join(", "),
      alternatives: alternativesOf(e).map((o) => ({ name: o.nameKo, url: o.url, type: typeName[o.type] })),
      dataDate: mapscle.snapshotDate,
    }),
  );
}

mkdirSync("public/data", { recursive: true });
writeFileSync(
  "public/data/chunks.json",
  JSON.stringify({ builtAt: new Date().toISOString(), dataDate: mapscle.snapshotDate, chunks }, null, 1) + "\n",
);
const bySource = chunks.reduce<Record<string, number>>((a, c) => ((a[c.source] = (a[c.source] ?? 0) + 1), a), {});
console.log(`청크 ${chunks.length}개`, bySource, `운동 ${exercises.length}개`);
