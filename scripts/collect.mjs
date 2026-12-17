#!/usr/bin/env node
// Collect Applyhome (청약홈) notices from data.go.kr OpenAPI and write
// normalized data/notices.json. No dependencies; Node 18+ (global fetch).
//
// Requires DATA_GO_KR_SERVICE_KEY (decoded key) in the environment.
// Services used:
//   - 한국부동산원_청약홈 분양정보 조회 서비스 (15098547)
//   - 한국부동산원_청약홈 청약접수 경쟁률 및 특별공급 신청현황 조회 서비스 (15098905)
//
// Endpoint and field names follow the public specifications. They have
// NOT been verified against live responses yet (no key at scaffold
// time); see README "검증 안 된 부분".

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizeNotice,
  normalizeHouseType,
  normalizeCompetition,
  normalizeWinningScore,
} from '../lib/core.js';

const KEY = process.env.DATA_GO_KR_SERVICE_KEY;
if (!KEY) {
  console.error(
    'DATA_GO_KR_SERVICE_KEY 환경변수가 없습니다.\n' +
      '공공데이터포털(data.go.kr)에서 청약홈 분양정보(15098547)와 경쟁률(15098905) ' +
      '서비스 활용신청 후 발급받은 키를 설정하세요. 자세한 방법은 README 참고.',
  );
  process.exit(1);
}

const DETAIL_BASE = 'https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1';
const CMPET_BASE = 'https://api.odcloud.kr/api/ApplyhomeInfoCmpetRtSvc/v1';

// kind -> [공고 목록 operation, 주택형 operation]
const DETAIL_OPS = {
  apt: ['getAPTLttotPblancDetail', 'getAPTLttotPblancMdl'],
  officetel: ['getUrbtyOfctlLttotPblancDetail', 'getUrbtyOfctlLttotPblancMdl'],
  remainder: ['getRemndrLttotPblancDetail', 'getRemndrLttotPblancMdl'],
  rental: ['getPblPvtRentLttotPblancDetail', 'getPblPvtRentLttotPblancMdl'],
  optional: ['getOPTLttotPblancDetail', 'getOPTLttotPblancMdl'],
};

async function fetchPage(base, operation, params) {
  const url = new URL(`${base}/${operation}`);
  url.searchParams.set('serviceKey', KEY);
  url.searchParams.set('page', '1');
  url.searchParams.set('perPage', '1000');
  url.searchParams.set('returnType', 'JSON');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${operation}: HTTP ${res.status}`);
  const body = await res.json();
  // odcloud wraps rows in `data`; some services use response.body.items.
  const rows = body.data || body.response?.body?.items || [];
  return Array.isArray(rows) ? rows : [rows];
}

// Recent window: notices announced in the last 90 days, plus anything
// whose reception is still ahead. The API filters by 모집공고일 range
// via cond[RCRIT_PBLANC_DE::GTE] style parameters.
function recentParams() {
  const from = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  return { 'cond[RCRIT_PBLANC_DE::GTE]': from };
}

async function collectKind(kind) {
  const [detailOp, mdlOp] = DETAIL_OPS[kind];
  const rows = await fetchPage(DETAIL_BASE, detailOp, recentParams());
  const notices = rows.map((raw) => normalizeNotice(raw, kind)).filter((n) => n.id && n.name);
  for (const notice of notices) {
    try {
      const types = await fetchPage(DETAIL_BASE, mdlOp, {
        'cond[HOUSE_MANAGE_NO::EQ]': notice.id,
      });
      notice.houseTypes = types.map(normalizeHouseType);
    } catch (err) {
      console.warn(`주택형 수집 실패 ${kind}/${notice.id}: ${err.message}`);
    }
  }
  return notices;
}

async function attachCompetition(notices) {
  // Competition / winning scores exist per notice once reception starts.
  // Best-effort: failures leave empty arrays instead of aborting.
  for (const notice of notices) {
    if (notice.kind !== 'apt' && notice.kind !== 'remainder') continue;
    try {
      const rows = await fetchPage(CMPET_BASE, 'getAPTLttotPblancCmpet', {
        'cond[HOUSE_MANAGE_NO::EQ]': notice.id,
      });
      notice.competition = rows.map(normalizeCompetition);
    } catch (err) {
      console.warn(`경쟁률 수집 실패 ${notice.id}: ${err.message}`);
    }
    try {
      const rows = await fetchPage(CMPET_BASE, 'getAPTLttotPblancScore', {
        'cond[HOUSE_MANAGE_NO::EQ]': notice.id,
      });
      notice.winningScores = rows.map(normalizeWinningScore);
    } catch (err) {
      console.warn(`당첨가점 수집 실패 ${notice.id}: ${err.message}`);
    }
  }
}

const all = [];
for (const kind of Object.keys(DETAIL_OPS)) {
  const notices = await collectKind(kind);
  console.log(`${kind}: ${notices.length}건`);
  all.push(...notices);
}
await attachCompetition(all);

const out = {
  sample: false,
  generatedAt: new Date().toISOString(),
  source: '공공데이터포털 한국부동산원 청약홈 분양정보 조회 서비스',
  notices: all,
};
const target = fileURLToPath(new URL('../data/notices.json', import.meta.url));
await mkdir(dirname(target), { recursive: true });
await writeFile(target, JSON.stringify(out, null, 2) + '\n');
console.log(`data/notices.json: 총 ${all.length}건 저장`);
