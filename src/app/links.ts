import { SITE_URL } from "../rag/config";

/**
 * 근거 원문 링크를 연다. 이 사이트가 만든 페이지(새로 쓴 운동 원문)는 현재 사이트 주소로 바꿔
 * 개발 서버에서도 열리게 하고, 섹션 앵커를 붙여 해당 부분으로 바로 이동한다.
 */
export function sourceHref(url: string, section?: string): string {
  if (!url.startsWith(`${SITE_URL}/`)) return url;
  const path = url.slice(SITE_URL.length + 1);
  return `${import.meta.env.BASE_URL}${path}${section && section !== "list" ? `#${section}` : ""}`;
}
