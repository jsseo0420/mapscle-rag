// RAG 공통 타입. React에 의존하지 않아 MAPSCLE로 그대로 옮길 수 있다.

export type Section = "overview" | "steps" | "cautions" | "tips" | "alternatives" | "list";
export type ChunkSource = "mapscle" | "fedb" | "group";
export type EquipmentType = "machine" | "free-weight" | "bodyweight";

export type Chunk = {
  /** `<source>:<key>#<section>` — 빌드를 다시 해도 바뀌지 않는다 */
  id: string;
  /** 원문 URL. 출처 칩이 이 주소로 연결된다 */
  url: string;
  /** 운동 이름 또는 부위 이름 */
  title: string;
  section: Section;
  sectionKo: string;
  /** 첫 줄은 "제목 · 섹션", 이후 본문 */
  text: string;
  source: ChunkSource;
  license: string;
  /** 운동 slug (부위 목록 청크는 없음) */
  exercise?: string;
  /** 도감 근육 ID */
  muscles: string[];
  /** 도감 부위 ID */
  groups: string[];
  equipmentType?: EquipmentType;
  /** 참고한 외부 자료 (새로 쓴 운동만). 원문(url)과 구분해 보여 준다 */
  referenceUrl?: string;
};

export type ChunkFile = {
  version: string;
  builtAt: string;
  /** 도감 스냅샷 날짜 */
  dataDate: string;
  model: string;
  dim: number;
  chunks: Chunk[];
};
