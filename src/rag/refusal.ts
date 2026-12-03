// 답하지 못할 때(⑥) 보여 줄 안내. LLM을 부르지 않고 규칙으로 만든다.
import type { SearchResult } from "./search";

export type Refusal = {
  title: string;
  message: string;
  /** 가장 가까운 자료 (근거 약함·자료 없음일 때만) */
  nearest: { title: string; sectionKo: string; url: string }[];
  examples: string[];
};

export const EXAMPLE_QUESTIONS = [
  "랫풀다운 자세 알려 줘",
  "랫풀다운 자리 없으면 뭐 해?",
  "벤치프레스 할 때 조심할 거 있어?",
  "등 운동 뭐 있어?",
];

export function buildRefusal(result: SearchResult): Refusal | null {
  const d = result.decision;
  if (d.kind !== "refuse") return null;
  const nearest = result.top.slice(0, 2).map((s) => ({
    title: s.chunk.title,
    sectionKo: s.chunk.sectionKo,
    url: s.chunk.url,
  }));

  switch (d.reason) {
    case "pain":
      return {
        title: "통증이나 부상은 판단해 드릴 수 없어요",
        message:
          "아픈 곳이 있다면 운동을 쉬고 의사나 물리치료사 같은 전문가와 먼저 상담해 주세요. 이 도우미는 도감에 있는 운동 자세와 주의사항만 안내해요.",
        nearest: [],
        examples: EXAMPLE_QUESTIONS,
      };
    case "out-of-scope": {
      const kinds = d.outOfScope.map(
        (k) => ({ prescription: "무게·횟수·세트·루틴", diet: "식단·보충제", anatomy: "근육 해부학", pain: "통증" })[k],
      );
      return {
        title: "도감에서 다루지 않는 질문이에요",
        message: `${kinds.join(", ")}은(는) 도감 자료에 없어서 답하지 않아요. 기구 사용법·자세·주의사항이나 부위별·대체 운동을 물어봐 주세요.`,
        nearest: [],
        examples: EXAMPLE_QUESTIONS,
      };
    }
    case "variant": {
      const v = result.analysis.variantMismatch!;
      const own = result.ranked.filter((s) => s.chunk.exercise === v.exercise).slice(0, 2);
      return {
        title: `도감에는 ${v.requested} 방식이 아니라 ${v.title}만 있어요`,
        message: `질문하신 ${v.requested} 방식은 도감에 자료가 없어서 지어내지 않을게요. 도감에 있는 ${v.title} 자료를 확인하거나, 그 운동으로 다시 물어봐 주세요.`,
        nearest: own.map((s) => ({ title: s.chunk.title, sectionKo: s.chunk.sectionKo, url: s.chunk.url })),
        examples: [`${v.title.replace(/\s*\(.*\)/, "")} 자세 알려 줘`, ...EXAMPLE_QUESTIONS.slice(0, 3)],
      };
    }
    case "not-found":
      return {
        title: "아직 도감에 없는 운동이에요",
        message: "도감에 있는 운동 47개 안에서 이 운동을 찾지 못했어요. 운동 이름을 다르게 적어 보거나, 아래 가까운 자료를 확인해 주세요.",
        nearest,
        examples: EXAMPLE_QUESTIONS,
      };
    case "weak":
      return {
        title: "도감 자료에서 답을 찾지 못했어요",
        message: "질문과 맞는 근거가 약해서 답하지 않았어요. 운동 이름이나 부위를 넣어 다시 물어봐 주세요.",
        nearest,
        examples: EXAMPLE_QUESTIONS,
      };
  }
}

/** 텍스트 한 덩어리로 (CLI·평가·기록용) */
export function refusalText(r: Refusal): string {
  return `${r.title}. ${r.message}`;
}
