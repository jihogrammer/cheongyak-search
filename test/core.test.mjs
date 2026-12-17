import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDate,
  normalizeNotice,
  normalizeHouseType,
  statusOf,
  dday,
  filterNotices,
  sortNotices,
  formatPrice,
} from '../lib/core.js';

const TODAY = '2026-12-17';

function notice(overrides = {}) {
  return {
    id: '1', kind: 'apt', kindLabel: 'APT', name: '샘플 아파트', region: '서울',
    address: '서울특별시 마포구', totalUnits: 100, builder: '샘플건설',
    receptionStart: '2026-12-16', receptionEnd: '2026-12-19',
    specialDate: null, rank1Date: null, rank2Date: null,
    houseTypes: [{ type: '84A', area: 84.9, generalUnits: 60, specialUnits: 40, totalUnits: 100, topPrice: 150000 }],
    competition: [], winningScores: [],
    ...overrides,
  };
}

test('parseDate handles API spellings', () => {
  assert.equal(parseDate('2026-12-17'), '2026-12-17');
  assert.equal(parseDate('20261217'), '2026-12-17');
  assert.equal(parseDate('2026.12.17'), '2026-12-17');
  assert.equal(parseDate(''), null);
  assert.equal(parseDate(null), null);
  assert.equal(parseDate('20261340'), null);
});

test('normalizeNotice maps API fields', () => {
  const n = normalizeNotice({
    HOUSE_MANAGE_NO: '2026000001', HOUSE_NM: '테스트', SUBSCRPT_AREA_CODE_NM: '경기',
    HSSPLY_ADRES: '경기도 성남시', TOT_SUPLY_HSHLDCO: '512',
    RCRIT_PBLANC_DE: '20261205', RCEPT_BGNDE: '2026-12-15', RCEPT_ENDDE: '2026-12-17',
    PRZWNER_PRESNATN_DE: '20261224', MVN_PREARNGE_YM: '202807',
    PBLANC_URL: 'https://example.com/notice',
  }, 'apt');
  assert.equal(n.id, '2026000001');
  assert.equal(n.region, '경기');
  assert.equal(n.totalUnits, 512);
  assert.equal(n.announceDate, '2026-12-05');
  assert.equal(n.winnerDate, '2026-12-24');
  assert.deepEqual(n.houseTypes, []);
});

test('normalizeHouseType keeps price in 만원', () => {
  const t = normalizeHouseType({
    HOUSE_TY: '084.9000A', SUPLY_AR: '84.9', GNRL_SUPLY_HSHLDCO: '60',
    SPSPLY_HSHLDCO: '40', SUPLY_HSHLDCO: '100', LTTOT_TOP_AMOUNT: '150,000',
  });
  assert.equal(t.area, 84.9);
  assert.equal(t.topPrice, 150000);
});

test('statusOf and dday', () => {
  assert.equal(statusOf(notice(), TODAY), '접수중');
  assert.equal(dday(notice(), TODAY), 2);
  assert.equal(statusOf(notice({ receptionStart: '2026-12-21', receptionEnd: '2026-12-23' }), TODAY), '예정');
  assert.equal(statusOf(notice({ receptionStart: '2026-12-01', receptionEnd: '2026-12-03' }), TODAY), '마감');
  assert.equal(statusOf(notice({ receptionStart: null, receptionEnd: null }), TODAY), '일정미정');
  assert.equal(dday(notice({ receptionEnd: null, rank1Date: null, rank2Date: null }), TODAY), null);
});

test('filterNotices: query, region, kind, status', () => {
  const list = [
    notice({ id: 'a' }),
    notice({ id: 'b', name: '부산 샘플', region: '부산', kind: 'remainder' }),
    notice({ id: 'c', receptionStart: '2026-12-21', receptionEnd: '2026-12-23' }),
  ];
  assert.deepEqual(filterNotices(list, { query: '부산' }, TODAY).map((n) => n.id), ['b']);
  assert.deepEqual(filterNotices(list, { region: '서울' }, TODAY).map((n) => n.id), ['a', 'c']);
  assert.deepEqual(filterNotices(list, { kind: 'remainder' }, TODAY).map((n) => n.id), ['b']);
  assert.deepEqual(filterNotices(list, { status: '예정' }, TODAY).map((n) => n.id), ['c']);
});

test('filterNotices: area and price ranges overlap any house type', () => {
  const list = [
    notice({ id: 'a' }), // 84.9㎡, 15억
    notice({ id: 'b', houseTypes: [{ type: '59A', area: 59.9, topPrice: 70000 }] }),
    notice({ id: 'c', houseTypes: [] }),
  ];
  assert.deepEqual(filterNotices(list, { areaMax: 60 }, TODAY).map((n) => n.id), ['b']);
  assert.deepEqual(filterNotices(list, { priceMin: 100000 }, TODAY).map((n) => n.id), ['a']);
  assert.deepEqual(filterNotices(list, {}, TODAY).map((n) => n.id), ['a', 'b', 'c']);
});

test('sortNotices: open by deadline, upcoming, then closed recent first', () => {
  const list = [
    notice({ id: 'closed-old', receptionStart: '2026-11-01', receptionEnd: '2026-11-03' }),
    notice({ id: 'upcoming', receptionStart: '2026-12-28', receptionEnd: '2026-12-30' }),
    notice({ id: 'open-late', receptionStart: '2026-12-16', receptionEnd: '2026-12-23' }),
    notice({ id: 'closed-recent', receptionStart: '2026-12-08', receptionEnd: '2026-12-10' }),
    notice({ id: 'open-soon', receptionStart: '2026-12-16', receptionEnd: '2026-12-18' }),
  ];
  assert.deepEqual(
    sortNotices(list, TODAY).map((n) => n.id),
    ['open-soon', 'open-late', 'upcoming', 'closed-recent', 'closed-old'],
  );
});

test('formatPrice', () => {
  assert.equal(formatPrice(150000), '15억');
  assert.equal(formatPrice(152000), '15.2억');
  assert.equal(formatPrice(8500), '8,500만');
  assert.equal(formatPrice(null), '—');
});
