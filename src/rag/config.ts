// 임베딩 설정. 청크(Node)와 질문(브라우저)이 반드시 같은 값을 써야 한다.
export const EMBED_MODEL = "Xenova/multilingual-e5-small";
export const EMBED_DTYPE = "q8" as const;
// e5 계열은 문서·질문 앞에 접두어를 붙여야 검색 품질이 나온다.
export const PASSAGE_PREFIX = "passage: ";
export const QUERY_PREFIX = "query: ";
