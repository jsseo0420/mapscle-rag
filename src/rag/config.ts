// 임베딩 설정. 청크(Node)와 질문(브라우저)이 반드시 같은 값을 써야 한다.
export const EMBED_MODEL = "Xenova/multilingual-e5-small";
export const EMBED_DTYPE = "q8" as const;
// e5 계열은 문서·질문 앞에 접두어를 붙여야 검색 품질이 나온다.
export const PASSAGE_PREFIX = "passage: ";
export const QUERY_PREFIX = "query: ";

// 배포 주소. 새로 쓴 운동 6개의 원문 페이지(public/exercises/*.html)가 여기에 올라간다.
// 화면에서는 이 주소로 시작하는 링크를 현재 사이트 주소로 바꿔 열어 개발 서버에서도 동작한다.
export const SITE_URL = "https://jsseo0420.github.io/mapscle-rag";
