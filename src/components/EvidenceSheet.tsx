import { useEffect } from "react";
import { sourceHref } from "../app/links";
import type { Turn } from "../app/turn";
import { Sheet } from "./Sheet";

const SECTION_KO: Record<string, string> = {
  overview: "개요",
  steps: "자세",
  cautions: "주의사항",
  tips: "요령",
  alternatives: "대체 운동",
  list: "부위 목록",
};
const GROUP_KO: Record<string, string> = { chest: "가슴", back: "등", shoulders: "어깨", arms: "팔", abs: "복근", legs: "하체" };
const DECISION_KO: Record<string, string> = {
  answer: "근거로 답함",
  partial: "범위 안 부분만 답함",
  refuse: "답하지 않음",
};
const REASON_KO: Record<string, string> = {
  pain: "통증·부상 질문",
  "out-of-scope": "도감 범위 밖",
  "not-found": "도감에 없는 운동",
  weak: "근거 약함",
  variant: "도감과 다른 기구",
};

/** 근거 보기 (F2): 검색 단계와 근거 원문, 원문 링크 */
export function EvidenceSheet({ turn, focus, onClose }: { turn: Turn | null; focus: number | null; onClose: () => void }) {
  useEffect(() => {
    if (turn && focus) setTimeout(() => document.getElementById(`ev-${focus}`)?.scrollIntoView({ block: "center" }), 50);
  }, [turn, focus]);

  const s = turn?.search;
  const a = s?.analysis;
  const cited = turn?.result?.citations?.cited ?? [];
  const topIds = new Set(s?.top.map((x) => x.chunk.id));
  const exerciseName = (slug: string) => s?.ranked.find((r) => r.chunk.exercise === slug)?.chunk.title ?? slug;

  return (
    <Sheet open={!!turn} title="근거 보기" onClose={onClose}>
      {turn && s && a && (
        <div className="space-y-5 text-sm">
          <section>
            <h3 className="font-bold">1. 질문 분석</h3>
            <dl className="mt-2 grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-1">
              <dt className="text-sub">찾은 운동</dt>
              <dd>{a.exercises.map(exerciseName).join(", ") || "-"}</dd>
              <dt className="text-sub">찾은 부위</dt>
              <dd>{a.groups.map((g) => GROUP_KO[g] ?? g).join(", ") || "-"}</dd>
              <dt className="text-sub">질문 의도</dt>
              <dd>{a.sections.map((x) => SECTION_KO[x]).join(", ") || "-"}</dd>
              <dt className="text-sub">쿼리 확장</dt>
              <dd className="break-words">{a.expansions.join(" · ") || "-"}</dd>
              <dt className="text-sub">판단</dt>
              <dd>
                {DECISION_KO[s.decision.kind]}
                {s.decision.kind === "refuse" && ` (${REASON_KO[s.decision.reason]})`}
              </dd>
              <dt className="text-sub">최고 코사인</dt>
              <dd className="tabular-nums">{s.topCos.toFixed(3)}</dd>
            </dl>
          </section>

          <section>
            <h3 className="font-bold">2. 후보 점수 (상위 8개)</h3>
            <p className="mt-1 text-xs text-sub">
              최종 = {s.options.alpha}×코사인 + {(1 - s.options.alpha).toFixed(1)}×BM25 (각각 0~1로 맞춤) + 가산점 · 상위 {s.options.k}개를 근거로 써요
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[20rem] text-xs tabular-nums">
                <thead className="text-sub">
                  <tr className="border-b border-line text-left">
                    <th className="py-1 font-normal">청크</th>
                    <th className="py-1 text-right font-normal">코사인</th>
                    <th className="py-1 text-right font-normal">BM25</th>
                    <th className="py-1 text-right font-normal">가산</th>
                    <th className="py-1 text-right font-normal">최종</th>
                  </tr>
                </thead>
                <tbody>
                  {s.ranked.slice(0, 8).map((r) => (
                    <tr key={r.chunk.id} className={`border-b border-line/60 ${topIds.has(r.chunk.id) ? "" : "text-sub"}`}>
                      <td className="max-w-[9rem] truncate py-1 pr-1" title={r.chunk.id}>
                        {r.chunk.title} · {SECTION_KO[r.chunk.section]}
                      </td>
                      <td className="py-1 text-right">{r.cos.toFixed(3)}</td>
                      <td className="py-1 text-right">{r.bm25N.toFixed(2)}</td>
                      <td className="py-1 text-right">{r.boost ? `+${r.boost.toFixed(2)}` : "-"}</td>
                      <td className="py-1 text-right font-bold">{r.score.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {turn.sources.length > 0 && (
            <section>
              <h3 className="font-bold">3. 답에 넣은 근거</h3>
              <ol className="mt-2 space-y-2">
                {turn.sources.map((src) => (
                  <li
                    key={src.id}
                    id={`ev-${src.n}`}
                    className={`rounded-xl border p-3 ${focus === src.n ? "border-accent bg-accent-bg" : "border-line bg-surface"}`}
                  >
                    <p className="font-bold">
                      <span className="text-accent-strong">[{src.n}]</span> {src.title} · {src.sectionKo}
                      {turn.result?.status === "answered" && !cited.includes(src.n) && (
                        <span className="ml-1 text-xs font-normal text-sub">(참고만 함)</span>
                      )}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">{src.text.split("\n").slice(1).join("\n")}</p>
                    <p className="mt-2 break-all text-xs text-sub">
                      {src.id} · {src.license}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-x-4">
                      <a href={sourceHref(src.url, src.section)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-bold text-accent-strong underline underline-offset-2">
                        원문 보기 ↗
                      </a>
                      {src.referenceUrl && (
                        <a href={src.referenceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sub underline underline-offset-2">
                          참고 자료(free-exercise-db) ↗
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}
