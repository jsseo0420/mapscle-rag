// 새로 쓴 운동 6개의 원문 페이지(정적 HTML). 출처 칩의 "원문 보기"가 이 페이지로 연결된다.
// MAPSCLE 기구 상세 페이지와 같은 순서(개요 → 자세 → 요령 → 주의사항 → 대체 운동)로 보여 준다.
import { SITE_URL } from "../../src/rag/config.ts";

export type ExercisePage = {
  slug: string;
  nameKo: string;
  nameEn: string;
  typeKo: string;
  primaryKo: string;
  secondaryKo: string;
  groupsKo: string;
  steps: string[];
  tips: string[];
  cautions: string[];
  reference?: { id: string; url: string };
  alternatives: { name: string; url: string; type: string }[];
  dataDate: string;
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// 같은 사이트 안의 페이지는 상대 경로로 (개발 서버·배포 모두 동작)
const href = (url: string) => (url.startsWith(`${SITE_URL}/exercises/`) ? `./${url.split("/").pop()}` : url);

export function renderExercisePage(e: ExercisePage): string {
  const list = (items: string[], ordered = false) =>
    items.length
      ? `<${ordered ? "ol" : "ul"}>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`
      : "<p class=\"sub\">없음</p>";

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(e.nameKo)} · 맵슬 운동 도우미</title>
<meta name="description" content="${esc(e.nameKo)}의 운동 자세, 요령, 주의사항. 맵슬 운동 도우미의 근거 원문입니다.">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>
  :root { --accent:#ff4d2e; --accent-strong:#c93014; --accent-bg:#fff0ec; --night:#131313; --ink:#1c1b1a; --sub:#6b6763; --line:#e7e5e2; --surface:#f6f5f3; }
  * { box-sizing: border-box; }
  body { margin:0; background:#fff; color:var(--ink); font-family:"Pretendard Variable","Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif; line-height:1.65; -webkit-text-size-adjust:100%; }
  header { background:var(--night); color:#fff; padding:12px 16px; }
  header a { color:#fff; text-decoration:none; font-weight:700; display:inline-flex; min-height:44px; align-items:center; }
  header b { color:var(--accent); }
  main { max-width:640px; margin:0 auto; padding:20px 16px 48px; }
  h1 { font-size:1.5rem; margin:0; }
  .en { color:var(--sub); margin:2px 0 16px; }
  h2 { font-size:1.05rem; margin:28px 0 8px; }
  dl { display:grid; grid-template-columns:7rem 1fr; gap:4px 8px; margin:0; background:var(--surface); border-radius:16px; padding:14px 16px; }
  dt { color:var(--sub); }
  dd { margin:0; }
  ol, ul { padding-left:1.3rem; margin:0; }
  li { margin:4px 0; }
  .sub { color:var(--sub); }
  .badge { display:inline-block; font-size:.75rem; font-weight:700; color:var(--accent-strong); background:var(--accent-bg); border-radius:999px; padding:2px 10px; margin-bottom:8px; }
  .alt { list-style:none; padding:0; }
  .alt li { margin:0; border-bottom:1px solid var(--line); }
  .alt a { color:var(--accent-strong); display:inline-flex; min-height:44px; align-items:center; }
  .source a { display:inline-flex; min-height:44px; align-items:center; }
  .source { margin-top:32px; border:1px solid var(--line); border-radius:16px; padding:14px 16px; font-size:.875rem; }
  .source a { color:var(--accent-strong); word-break:break-all; }
</style>
</head>
<body>
<header><a href="../">← <b>MAPSCLE</b>&nbsp;운동 도우미</a></header>
<main>
  <span class="badge">참고 자료 기반 재작성</span>
  <h1>${esc(e.nameKo)}</h1>
  <p class="en">${esc(e.nameEn)}</p>

  <h2 id="overview">개요</h2>
  <dl>
    <dt>종류</dt><dd>${esc(e.typeKo)}</dd>
    <dt>주동근</dt><dd>${esc(e.primaryKo)}</dd>
    <dt>보조근</dt><dd>${esc(e.secondaryKo)}</dd>
    <dt>운동 부위</dt><dd>${esc(e.groupsKo)}</dd>
  </dl>

  <h2 id="steps">운동 자세</h2>
  ${list(e.steps, true)}

  <h2 id="tips">요령</h2>
  ${list(e.tips)}

  <h2 id="cautions">주의사항</h2>
  ${list(e.cautions)}

  <h2 id="alternatives">대체 운동</h2>
  <ul class="alt">${e.alternatives.map((a) => `<li><a href="${esc(href(a.url))}">${esc(a.name)}</a> <span class="sub">(${esc(a.type)})</span></li>`).join("")}</ul>

  <div class="source">
    <p style="margin:0 0 6px"><b>출처</b></p>
    <p style="margin:0">이 운동은 맵슬 도감에 아직 없어서, 퍼블릭 도메인(Unlicense) 자료인 free-exercise-db의 정보(주동근·동작 순서)를 참고해 도감 형식의 한국어로 새로 썼어요. 영어 원문 문장과 사진은 쓰지 않았어요.</p>
    ${e.reference ? `<p style="margin:8px 0 0">참고한 자료: <a href="${esc(e.reference.url)}" rel="noreferrer">free-exercise-db · ${esc(e.reference.id)}</a></p>` : ""}
    <p class="sub" style="margin:8px 0 0">자료 기준일 ${esc(e.dataDate)}</p>
  </div>
</main>
</body>
</html>
`;
}
