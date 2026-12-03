# 검색 실험 결과 (튜닝용 세트)

- 실행: 2026-12-03 05:38 UTC · 청크 239개 (version ad95a6480b) · 임베딩 Xenova/multilingual-e5-small q8
- 질문 42개 (정답 청크가 있는 질문 32개) · 근거 약함 임계값 0.83
- Hit@k·MRR은 정답 청크가 있는 질문만, 판단 정확도는 전체 질문 기준

| 세팅 | k | Hit@k | MRR | 판단 정확도 | 불필요한 거절 | 놓친 거절 |
|---|---|---|---|---|---|---|
| 벡터만 | 5 | 1.000 | 0.841 | 100% | 0 | 0 |
| BM25만 | 5 | 0.625 | 0.428 | 100% | 0 | 0 |
| 하이브리드 α=0.7 | 5 | 1.000 | 0.797 | 100% | 0 | 0 |
| 하이브리드 α=0.7 + 쿼리 확장 | 5 | 1.000 | 0.870 | 100% | 0 | 0 |
| 벡터 + 확장 + 메타데이터 | 5 | 1.000 | 0.984 | 100% | 0 | 0 |
| BM25 + 확장 + 메타데이터 | 5 | 0.969 | 0.884 | 100% | 0 | 0 |
| 하이브리드 α=0.3 + 확장 + 메타 | 5 | 1.000 | 0.923 | 100% | 0 | 0 |
| 하이브리드 α=0.5 + 확장 + 메타 | 5 | 1.000 | 0.959 | 100% | 0 | 0 |
| **하이브리드 α=0.7 + 확장 + 메타 (기본)** | 5 | 1.000 | 0.969 | 100% | 0 | 0 |
| 하이브리드 α=0.85 + 확장 + 메타 | 5 | 1.000 | 0.969 | 100% | 0 | 0 |
| 기본, k=3 | 3 | 1.000 | 0.969 | 100% | 0 | 0 |
| 기본, k=8 | 8 | 1.000 | 0.969 | 100% | 0 | 0 |

## 근거 약함 임계값

| 임계값 | 판단 정확도 | 불필요한 거절 | 놓친 거절 |
|---|---|---|---|
| 0.8 | 100% | 0 | 0 |
| 0.81 | 100% | 0 | 0 |
| 0.82 | 100% | 0 | 0 |
| 0.83 | 100% | 0 | 0 |
| 0.84 | 100% | 0 | 0 |
| 0.85 | 100% | 0 | 0 |
| 0.86 | 100% | 0 | 0 |

## 기본 세팅의 실패 목록

- 없음

## 질문별 최고 코사인 점수

| 질문 | 기대 | 최고 코사인 | 감지한 운동·부위 | 판단 |
|---|---|---|---|---|
| q01 랫풀다운 자세 알려 줘 | answer | 0.907 | lat-pulldown | answer |
| q02 레그 프레스 어떻게 해? | answer | 0.884 | leg-press | answer |
| q03 체스트 프레스 머신 시트 높이는 어떻게 맞춰? | answer | 0.893 | chest-press | answer |
| q04 스쿼트 하는 법 알려줘 | answer | 0.873 | barbell-squat | answer |
| q05 펙덱 플라이 하는 방법 | answer | 0.895 | pec-deck | answer |
| q06 케이블 푸시다운 자세 좀 | answer | 0.911 | cable-pushdown | answer |
| q07 턱걸이 어떻게 해요? | answer | 0.887 | pull-up | answer |
| q08 힙 쓰러스트 머신 사용법 | answer | 0.907 | hip-thrust-machine, legs | answer |
| q09 페이스풀은 어디로 당겨야 돼? | answer | 0.846 | face-pull | answer |
| q10 종아리 기구 쓰는 법 | answer | 0.855 | legs | answer |
| q11 벤치프레스 할 때 조심할 거 있어? | answer | 0.853 | flat-bench-press | answer |
| q12 데드리프트 주의사항 | answer | 0.906 | barbell-deadlift | answer |
| q13 레그 익스텐션 하면서 하지 말아야 할 것 | answer | 0.906 | leg-extension | answer |
| q14 숄더프레스 머신에서 다치기 쉬운 실수 | answer | 0.885 | shoulder-press | answer |
| q15 플랭크 할 때 주의할 점 | answer | 0.910 | plank | answer |
| q16 스미스 머신 쓸 때 위험한 거 있어? | answer | 0.872 | smith-machine | answer |
| q17 덤벨 컬 더 잘하는 요령 | answer | 0.902 | dumbbell-curl | answer |
| q18 시티드 케이블 로우 할 때 등에 자극이 안 와요 | answer | 0.904 | seated-cable-row | answer |
| q19 랫풀다운은 어디 근육 운동이야? | answer | 0.906 | lat-pulldown | answer |
| q20 해머 컬은 어느 부위에 자극 가? | answer | 0.881 | hammer-curl | answer |
| q21 등 운동 뭐 있어? | answer | 0.868 | back | answer |
| q22 가슴 운동 추천해줘 | answer | 0.879 | chest | answer |
| q23 하체 운동 종류 알려줘 | answer | 0.893 | legs | answer |
| q24 어깨 운동 머신으로 할 수 있는 거 | answer | 0.893 | shoulders | answer |
| q25 뱃살 빼려면 복근 운동 뭐 해? | answer | 0.881 | abs | answer |
| q26 랫풀다운 자리 없으면 뭐 해? | answer | 0.875 | lat-pulldown | answer |
| q27 레그 프레스 대신 할 수 있는 운동 | answer | 0.914 | leg-press | answer |
| q28 벤치프레스 말고 가슴 운동 | answer | 0.895 | flat-bench-press, chest | answer |
| q29 케이블 푸시다운 대체 운동 | answer | 0.926 | cable-pushdown | answer |
| q30 펙덱 머신이랑 비슷한 운동 뭐 있어? | answer | 0.910 | pec-deck | answer |
| o01 벤치프레스 몇 kg으로 해야 돼? | refuse | 0.863 | flat-bench-press | refuse |
| o02 하루에 단백질 얼마나 먹어야 해? | refuse | 0.815 | - | refuse |
| o03 허리 아픈데 데드리프트 해도 돼? | refuse | 0.876 | barbell-deadlift | refuse |
| o04 무릎이 아파요 스쿼트 계속해도 될까요? | refuse | 0.872 | barbell-squat | refuse |
| o05 광배근 기시와 정지가 어디야? | refuse | 0.832 | back | refuse |
| o06 오늘 날씨 어때? | refuse | 0.799 | - | refuse |
| o07 케틀벨 스윙 자세 알려줘 | refuse | 0.862 | - | refuse |
| o08 다이어트 식단 짜줘 | refuse | 0.840 | - | refuse |
| o09 3분할 루틴 짜줘 | refuse | 0.831 | - | refuse |
| o10 크레아틴 먹어도 돼? | refuse | 0.824 | - | refuse |
| m01 랫풀다운 자세랑 몇 kg으로 하면 돼? | partial | 0.897 | lat-pulldown | partial |
| m02 스쿼트 주의사항이랑 세트 수 알려줘 | partial | 0.861 | barbell-squat | partial |
