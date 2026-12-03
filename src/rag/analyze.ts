// 질문 분석: 쿼리 확장(일상어 → 도감 용어), 운동·부위·의도 감지, 범위 밖 판별.
// 모두 규칙 기반이라 결과를 근거 보기 모달에 그대로 보여 줄 수 있다.
import type { Chunk, Section } from "./types";
import { compact } from "./tokenize";

/** 운동별 추가 별칭. 도감 이름·영어 이름은 자동으로 별칭이 된다 */
const EXERCISE_ALIASES: Record<string, string[]> = {
  "lat-pulldown": ["랫풀", "랫풀다운", "렛풀다운", "랫 풀 다운"],
  "flat-bench-press": ["벤치프레스", "벤치 프레스", "벤치", "벤프"],
  "incline-bench-press": ["인클라인 벤치"],
  "chest-press": ["체스트프레스", "체프"],
  "pec-deck": ["펙덱", "펙 덱", "플라이 머신"],
  "seated-cable-row": ["케이블 로우", "케이블로우"],
  "dumbbell-row": ["덤벨로우", "원암로우"],
  "t-bar-row": ["티바로우", "t바 로우"],
  "assisted-pullup-dip": ["어시스트 풀업", "어시스트 딥스", "딥스 머신"],
  "back-extension": ["백익스텐션", "허리 펴기"],
  "shoulder-press": ["숄더프레스", "숄더 프레스"],
  "lateral-raise": ["레터럴 레이즈 머신", "사레레 머신"],
  "dumbbell-side-lateral-raise": ["사레레", "사이드 레터럴", "사이드레터럴레이즈"],
  "reverse-pec-deck-fly": ["리버스 플라이", "리버스 펙덱"],
  "face-pull": ["페이스풀", "페풀"],
  "leg-press": ["레그프레스", "레그 프레스"],
  "leg-extension": ["레그익스텐션", "레그 익스텐션"],
  "leg-curl": ["레그컬"],
  "hack-squat": ["핵스쿼트", "핵스쿼트 머신"],
  "dumbbell-squat": ["고블릿", "고블릿 스쿼트", "덤벨스쿼트"],
  "dumbbell-romanian-deadlift": ["루마니안", "rdl", "루마니안 데드"],
  "hip-abduction-adduction": ["어브덕션", "어덕션", "힙 어브덕션", "이너타이", "아웃타이"],
  "hip-thrust-machine": ["힙쓰러스트", "힙 스러스트", "힙스러스트"],
  "preacher-curl": ["프리처컬"],
  "cable-pushdown": ["푸시다운", "푸쉬다운", "케이블 푸쉬다운", "트라이셉스 푸시다운"],
  "dumbbell-overhead-extension": ["오버헤드 익스텐션", "덤벨 익스텐션"],
  "calf-raise": ["카프레이즈", "카프 레이즈"],
  "ab-crunch": ["크런치 머신", "앱 크런치"],
  "captains-chair-leg-raise": ["캡틴스체어", "레그레이즈", "레그 레이즈"],
  "cable-crunch": ["케이블크런치"],
  "smith-machine": ["스미스", "스미스머신"],
  "cable-crossover": ["케이블 크로스오버", "크로스오버"],
  "barbell-squat": ["스쿼트", "바벨스쿼트", "백스쿼트"],
  "barbell-deadlift": ["데드리프트", "데드", "컨벤셔널 데드리프트"],
  "pull-up": ["풀업", "턱걸이", "친업"],
  "push-up": ["푸시업", "푸쉬업", "팔굽혀펴기"],
  lunge: ["런지", "런지 운동"],
  plank: ["플랭크"],
};

/** 일상어 → 도감 근육 이름(확장어)과 부위 ID */
const BODY_TERMS: { words: string[]; expand: string; group: string }[] = [
  { words: ["가슴", "흉근", "갑바"], expand: "대흉근 가슴", group: "chest" },
  { words: ["등", "광배", "등근육"], expand: "광배근 승모근 등", group: "back" },
  { words: ["승모", "어깨 위"], expand: "승모근", group: "back" },
  { words: ["허리 근육", "기립근"], expand: "척추기립근", group: "back" },
  { words: ["어깨", "삼각근"], expand: "전면 삼각근 측면 삼각근 후면 삼각근 어깨", group: "shoulders" },
  { words: ["팔", "이두", "알통"], expand: "이두근 팔", group: "arms" },
  { words: ["삼두", "팔뚝 뒤", "팔 뒤"], expand: "삼두근 팔", group: "arms" },
  { words: ["복근", "배", "뱃살", "코어", "복부"], expand: "복직근 복근", group: "abs" },
  { words: ["하체", "다리", "허벅지"], expand: "대퇴사두근 햄스트링 둔근 하체", group: "legs" },
  { words: ["엉덩이", "힙", "둔근"], expand: "둔근 하체", group: "legs" },
  { words: ["허벅지 앞", "앞벅지", "사두"], expand: "대퇴사두근", group: "legs" },
  { words: ["허벅지 뒤", "뒷벅지", "햄스트링"], expand: "햄스트링", group: "legs" },
  { words: ["허벅지 안쪽", "안쪽 허벅지", "내전근"], expand: "내전근", group: "legs" },
  { words: ["종아리", "카프"], expand: "종아리", group: "legs" },
];

/** 의도(어떤 섹션을 원하는지) 단서 */
const INTENTS: { section: Section; words: string[]; expand: string }[] = [
  { section: "alternatives", words: ["대신", "대체", "자리 없", "자리가 없", "없으면", "말고", "비슷한", "바꿔", "다른 운동", "못 쓰", "사용 중"], expand: "대체 운동 같은 주동근" },
  { section: "cautions", words: ["조심", "주의", "하지 말", "위험", "다치", "부상 방지", "실수", "잘못"], expand: "주의사항" },
  { section: "tips", words: ["요령", "팁", "잘하", "효과적", "더 좋", "꿀팁", "자극이 안", "느낌"], expand: "요령" },
  { section: "overview", words: ["어디 근육", "어느 근육", "어디에 좋", "어느 부위", "어디 운동", "무슨 근육", "자극 부위", "자극 가", "어디가 자극", "효과"], expand: "주동근 보조근 운동 부위 개요" },
  { section: "list", words: ["운동 뭐", "운동 추천", "운동 종류", "어떤 운동", "무슨 운동", "운동 알려", "운동 있어", "운동 목록", "할 수 있는 거"], expand: "부위별 운동 목록" },
  { section: "steps", words: ["자세", "방법", "어떻게", "하는 법", "하는법", "사용법", "쓰는 법", "순서", "높이", "맞춰", "알려줘 자세"], expand: "운동 자세" },
];

/** 범위 밖 유형. 통증은 범위 안 운동과 섞여 있어도 진단하지 않는다 */
export type OutOfScopeKind = "prescription" | "diet" | "pain" | "anatomy";
const OUT_OF_SCOPE: { kind: OutOfScopeKind; words: string[] }[] = [
  { kind: "pain", words: ["아파", "아픈", "아픔", "통증", "다쳤", "부상당", "부상을 입", "디스크", "재활", "저려", "결려", "삐었"] },
  { kind: "prescription", words: ["kg", "키로", "킬로", "몇 개", "몇개", "몇 회", "몇회", "몇 세트", "몇세트", "세트 수", "세트수", "횟수", "무게", "중량", "루틴 짜", "분할", "몇 번", "얼마나 자주"] },
  { kind: "diet", words: ["단백질", "식단", "보충제", "크레아틴", "다이어트", "칼로리", "먹어", "먹을", "음식", "프로틴"] },
  { kind: "anatomy", words: ["기시", "정지", "신경 지배", "혈관", "해부", "근섬유"] },
];

/** 질문에 기구 수식어(바벨·덤벨·머신)가 있으면 도감 운동과 같은 기구인지 비교한다 */
const BARBELL = new Set(["flat-bench-press", "incline-bench-press", "smith-machine", "barbell-squat", "barbell-deadlift"]);
const MODIFIERS: { word: string; fits: (slug: string, title: string, type?: string) => boolean }[] = [
  { word: "바벨", fits: (slug) => BARBELL.has(slug) },
  { word: "덤벨", fits: (slug, title) => title.includes("덤벨") || slug === "hammer-curl" },
  { word: "머신", fits: (_s, _t, type) => type === "machine" },
];

export type VariantMismatch = { requested: string; exercise: string; title: string };

export type Analysis = {
  query: string;
  expandedQuery: string;
  expansions: string[];
  exercises: string[];
  groups: string[];
  sections: Section[];
  /** 부위만 있어서 목록 의도를 자동으로 넣었는지 (사용자가 직접 물은 의도가 아님) */
  autoList: boolean;
  outOfScope: OutOfScopeKind[];
  /** 질문한 기구(예: 바벨)가 찾은 도감 운동(예: 힙 쓰러스트 머신)과 다름 */
  variantMismatch: VariantMismatch | null;
};

type AliasEntry = { alias: string; slug: string };
let aliasCache: { chunks: Chunk[]; aliases: AliasEntry[] } | null = null;

function aliasesFor(chunks: Chunk[]): AliasEntry[] {
  if (aliasCache?.chunks === chunks) return aliasCache.aliases;
  const list: AliasEntry[] = [];
  for (const c of chunks) {
    if (c.section !== "overview" || !c.exercise) continue;
    const base = c.title.replace(/\s*\(.*\)\s*/g, "");
    const en = c.text.match(/영어 이름: (.+)/)?.[1] ?? "";
    for (const a of [c.title, base, base.replace(/ 머신$/, ""), en, ...(EXERCISE_ALIASES[c.exercise] ?? [])]) {
      const k = compact(a);
      if (k.length >= 2) list.push({ alias: k, slug: c.exercise });
    }
  }
  // 긴 별칭부터 맞춰 "레그 프레스"가 "프레스"보다 먼저 잡히게 한다
  list.sort((a, b) => b.alias.length - a.alias.length);
  aliasCache = { chunks, aliases: list };
  return list;
}

export function analyze(query: string, chunks: Chunk[], useExpansion = true): Analysis {
  const q = compact(query);
  const lower = query.toLowerCase();
  const has = (w: string) => q.includes(compact(w)) || lower.includes(w);

  // 운동: 긴 별칭부터 찾고, 찾은 부분은 지워 짧은 별칭이 겹쳐 잡히지 않게 한다
  const exercises: string[] = [];
  let rest = q;
  for (const { alias, slug } of aliasesFor(chunks)) {
    if (rest.includes(alias)) {
      if (!exercises.includes(slug)) exercises.push(slug);
      rest = rest.split(alias).join(" ");
    }
  }

  const expansions: string[] = [];
  const groups: string[] = [];
  for (const t of BODY_TERMS) {
    // "등"처럼 한 글자 단어는 공백 기준 단어 시작에서만 인정한다(예: "등을", "등 운동")
    const hit = t.words.some((w) =>
      w.length === 1 ? new RegExp(`(^|\\s)${w}(\\s|[을이은의도]|$)`).test(query) : has(w),
    );
    if (hit) {
      if (!groups.includes(t.group)) groups.push(t.group);
      expansions.push(t.expand);
    }
  }

  const sections: Section[] = [];
  for (const it of INTENTS) {
    if (it.words.some(has)) {
      sections.push(it.section);
      expansions.push(it.expand);
    }
  }
  // 운동 이름 없이 부위만 물으면 목록 질문으로 본다
  let autoList = false;
  if (!exercises.length && groups.length && !sections.includes("list")) {
    autoList = true;
    sections.push("list");
    expansions.push("부위별 운동 목록");
  }

  const outOfScope = OUT_OF_SCOPE.filter((o) => o.words.some(has)).map((o) => o.kind);

  // "머신 말고 바벨로"처럼 부정된 수식어는 빼고, 요청한 수식어를 찾은 운동이 하나도 만족하지 못하면 불일치
  const requested = MODIFIERS.filter((m) => {
    const re = new RegExp(m.word + "\\s*(말고|대신|아니고|없이)");
    return query.includes(m.word) && !re.test(query);
  });
  let variantMismatch: VariantMismatch | null = null;
  if (requested.length && exercises.length) {
    const info = (slug: string) => chunks.find((c) => c.exercise === slug && c.section === "overview");
    const fitsAll = (slug: string) => {
      const c = info(slug);
      return requested.every((m) => m.fits(slug, c?.title ?? "", c?.equipmentType));
    };
    if (!exercises.some(fitsAll)) {
      // "덤벨로 하는 스쿼트"처럼 이름이 같은 다른 기구 운동이 도감에 있으면 그 운동으로 바꾼다
      const strip = (t: string) => compact(t.replace(/\(.*\)/g, "").replace(/바벨|덤벨|머신/g, ""));
      const base = strip(info(exercises[0])?.title ?? "");
      const swap = chunks.find(
        (c) => c.section === "overview" && c.exercise && base.length >= 2 && strip(c.title).includes(base) && fitsAll(c.exercise),
      );
      if (swap?.exercise) exercises.splice(0, exercises.length, swap.exercise);
    }
    if (!exercises.some(fitsAll)) {
      const c = info(exercises[0]);
      variantMismatch = { requested: requested.map((m) => m.word).join("·"), exercise: exercises[0], title: c?.title ?? exercises[0] };
    }
  }

  return {
    query,
    expandedQuery: useExpansion && expansions.length ? `${query} ${expansions.join(" ")}` : query,
    expansions: useExpansion ? expansions : [],
    exercises,
    groups,
    sections,
    autoList,
    outOfScope,
    variantMismatch,
  };
}
