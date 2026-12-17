# 청약 검색

한국 청약 분양 공고를 수집해 정적 페이지에서 검색하는 프로젝트입니다.
서버 없이 GitHub Actions 수집 + GitHub Pages 배포로 운영합니다.

## 구조

```
scripts/collect.mjs   공공데이터포털 API 수집 -> data/notices.json 정규화
lib/core.js           정규화/상태/필터/정렬 순수 로직 (수집기, 페이지, 테스트 공유)
data/notices.json     수집 결과 (현재는 샘플 데이터)
index.html, app.js, styles.css   빌드 없는 정적 검색 페이지
.github/workflows/collect.yml    매일 07:00 KST 수집 후 변경 시 커밋
.github/workflows/pages.yml      main 푸시 시 Pages 배포
test/core.test.mjs    node --test
```

데이터가 Git 히스토리에 쌓이므로 공고 변경 이력을 커밋으로 추적할 수 있습니다.

## 데이터 출처

- [한국부동산원_청약홈 분양정보 조회 서비스](https://www.data.go.kr/data/15098547/openapi.do) (공공데이터포털 15098547)
  - APT, 오피스텔/도시형/민간임대, 무순위/잔여세대, 공공지원민간임대, 임의공급 공고와 주택형별 정보
- 한국부동산원_청약홈 청약접수 경쟁률 및 특별공급 신청현황 조회 서비스 (15098905)
  - 경쟁률, 당첨 가점

일정과 자격의 최종 확인은 [청약홈](https://www.applyhome.co.kr/) 원본 공고로 하세요.

## 서비스 키 발급과 시크릿 등록

1. [공공데이터포털](https://www.data.go.kr/) 회원가입
2. 위 두 서비스 페이지에서 각각 **활용신청** (개발계정은 자동승인)
3. 마이페이지에서 발급된 **일반 인증키(Decoding)** 확인
4. GitHub 저장소 Settings → Secrets and variables → Actions에
   `DATA_GO_KR_SERVICE_KEY` 이름으로 등록

키는 코드와 커밋에 절대 넣지 않습니다. 수집 스크립트는 환경변수
`DATA_GO_KR_SERVICE_KEY`로만 키를 읽고, 없으면 오류로 종료합니다.

## 로컬 실행

```sh
# 페이지 (샘플 데이터로 동작)
python3 -m http.server 8000
# http://localhost:8000

# 테스트
node --test

# 실제 수집 (키 필요)
DATA_GO_KR_SERVICE_KEY=... node scripts/collect.mjs
```

## 검색 기능

- 단지명/주소/시공사 검색, 지역/공고 유형/접수 상태 필터
- 면적(㎡), 분양가(억) 범위 필터
- 마감 임박순 정렬, 접수 중 공고 D-day 표시
- 상세 펼침: 일정, 주택형 표, 경쟁률/당첨 가점, 원본 공고 링크

## 검증 안 된 부분

서비스 키가 없는 상태에서 골격을 만들었기 때문에 아래는 공개 명세와
일반적인 odcloud API 관례로 작성했고, 실제 응답으로 확인하지 못했습니다.
키 발급 후 첫 수집에서 확인이 필요합니다.

- 오퍼레이션 이름: `getAPTLttotPblancDetail`/`getAPTLttotPblancMdl` 등
  유형별 Detail/Mdl 쌍, 경쟁률 `getAPTLttotPblancCmpet`, 당첨가점
  `getAPTLttotPblancScore`
- 모집공고일 범위 조건 파라미터 `cond[RCRIT_PBLANC_DE::GTE]`와
  주택관리번호 조건 `cond[HOUSE_MANAGE_NO::EQ]`
- 응답 래핑 형태 (`data` 배열 가정, `response.body.items` 폴백 포함)
- 유형별 필드 차이: 오피스텔/임대/임의공급은 접수일 필드명이 APT와
  다를 수 있어 폴백을 뒀지만 실측 전입니다
- 분양가 단위(만원)와 주택형 면적 필드(`SUPLY_AR`/`EXCLUSE_AR`)

현재 `data/notices.json`은 실제 공고처럼 보이는 **샘플 14건**이며,
파일의 `sample: true`와 페이지 배너로 표시됩니다. 첫 실제 수집이
성공하면 샘플은 덮어써집니다.

## 다음 단계 후보

- LH 분양/임대 공고 API 추가, SH/GH 게시판 수집 검토
- 관심 지역/조건 저장과 신규 공고 알림
- 경쟁률/가점 이력 축적과 단지별 추이
