// Shared pure logic: normalization of Applyhome (청약홈) API rows,
// status derivation, filtering and sorting. Used by the collector
// (scripts/collect.mjs), the static page (app.js) and the tests.

export const KINDS = {
  apt: 'APT',
  officetel: '오피스텔/도시형/민간임대',
  remainder: '무순위/잔여세대',
  rental: '공공지원민간임대',
  optional: '임의공급',
};

// Normalize the many date spellings the API uses ("2026-12-17",
// "20261217", "2026.12.17") to "YYYY-MM-DD". Returns null when absent
// or unparseable.
export function parseDate(value) {
  if (value == null) return null;
  const digits = String(value).replace(/\D/g, '');
  if (digits.length < 8) return null;
  const y = digits.slice(0, 4);
  const m = digits.slice(4, 6);
  const d = digits.slice(6, 8);
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${y}-${m}-${d}`;
}

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function str(value) {
  if (value == null) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

// One raw 공고 row from ApplyhomeInfoDetailSvc -> normalized notice.
// Field names follow the public API specification; see README for the
// parts that could not be verified without a service key.
export function normalizeNotice(raw, kind) {
  const receptionStart = parseDate(raw.RCEPT_BGNDE) || parseDate(raw.SUBSCRPT_RCEPT_BGNDE);
  const receptionEnd = parseDate(raw.RCEPT_ENDDE) || parseDate(raw.SUBSCRPT_RCEPT_ENDDE);
  return {
    id: str(raw.HOUSE_MANAGE_NO) || str(raw.PBLANC_NO),
    kind,
    kindLabel: KINDS[kind] || kind,
    name: str(raw.HOUSE_NM),
    region: str(raw.SUBSCRPT_AREA_CODE_NM),
    address: str(raw.HSSPLY_ADRES),
    totalUnits: num(raw.TOT_SUPLY_HSHLDCO),
    announceDate: parseDate(raw.RCRIT_PBLANC_DE),
    specialDate: parseDate(raw.SPSPLY_RCEPT_BGNDE),
    rank1Date: parseDate(raw.GNRL_RNK1_CRSPAREA_RCPTDE) || parseDate(raw.GNRL_RNK1_ETC_AREA_RCPTDE),
    rank2Date: parseDate(raw.GNRL_RNK2_CRSPAREA_RCPTDE) || parseDate(raw.GNRL_RNK2_ETC_AREA_RCPTDE),
    receptionStart,
    receptionEnd,
    winnerDate: parseDate(raw.PRZWNER_PRESNATN_DE),
    contractStart: parseDate(raw.CNTRCT_CNCLS_BGNDE),
    contractEnd: parseDate(raw.CNTRCT_CNCLS_ENDDE),
    moveIn: str(raw.MVN_PREARNGE_YM),
    builder: str(raw.BSNS_MBY_NM) || str(raw.CNSTRCT_ENTRPS_NM),
    homepage: str(raw.HMPG_ADRES),
    noticeUrl: str(raw.PBLANC_URL),
    houseTypes: [],
    competition: [],
    winningScores: [],
  };
}

// One raw 주택형 row. topPrice is in 만원, as the API reports it.
export function normalizeHouseType(raw) {
  return {
    type: str(raw.HOUSE_TY) || str(raw.MODEL_NO),
    area: num(raw.SUPLY_AR) ?? num(raw.EXCLUSE_AR),
    generalUnits: num(raw.GNRL_SUPLY_HSHLDCO),
    specialUnits: num(raw.SPSPLY_HSHLDCO),
    totalUnits: num(raw.SUPLY_HSHLDCO),
    topPrice: num(raw.LTTOT_TOP_AMOUNT),
  };
}

export function normalizeCompetition(raw) {
  return {
    type: str(raw.HOUSE_TY),
    rank: num(raw.SUBSCRPT_RANK_CODE),
    residence: str(raw.RESIDE_SENM),
    applicants: num(raw.REQ_CNT),
    rate: str(raw.CMPET_RATE),
  };
}

export function normalizeWinningScore(raw) {
  return {
    type: str(raw.HOUSE_TY),
    residence: str(raw.RESIDE_SENM),
    lowest: num(raw.LWET_SCORE),
    highest: num(raw.TOP_SCORE),
    average: num(raw.AVRG_SCORE),
  };
}

// Reception status relative to `today` ("YYYY-MM-DD").
// 예정: before reception, 접수중: within, 마감: after end,
// 발표대기/완료 are folded into 마감 with winnerDate shown separately.
export function statusOf(notice, today) {
  const start = notice.receptionStart || notice.specialDate;
  const end = notice.receptionEnd || notice.rank2Date || notice.rank1Date;
  if (!start && !end) return '일정미정';
  if (start && today < start) return '예정';
  if (end && today > end) return '마감';
  return '접수중';
}

// Days until reception end (negative once closed). null if unknown.
export function dday(notice, today) {
  const end = notice.receptionEnd || notice.rank2Date || notice.rank1Date;
  if (!end) return null;
  const ms = Date.parse(end) - Date.parse(today);
  return Math.round(ms / 86400000);
}

export function priceRange(notice) {
  const prices = notice.houseTypes.map((t) => t.topPrice).filter((p) => p != null);
  if (!prices.length) return null;
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

export function areaRange(notice) {
  const areas = notice.houseTypes.map((t) => t.area).filter((a) => a != null);
  if (!areas.length) return null;
  return { min: Math.min(...areas), max: Math.max(...areas) };
}

// criteria: {query, region, kind, status, areaMin, areaMax,
//            priceMin, priceMax} — prices in 만원, areas in ㎡.
// Range filters keep a notice when any house type overlaps the range;
// notices without house-type data are dropped only when a range is set.
export function filterNotices(notices, criteria, today) {
  const q = (criteria.query || '').trim().toLowerCase();
  return notices.filter((n) => {
    if (q) {
      const hay = `${n.name || ''} ${n.address || ''} ${n.region || ''} ${n.builder || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (criteria.region && n.region !== criteria.region) return false;
    if (criteria.kind && n.kind !== criteria.kind) return false;
    if (criteria.status && statusOf(n, today) !== criteria.status) return false;
    if (criteria.areaMin != null || criteria.areaMax != null) {
      const r = areaRange(n);
      if (!r) return false;
      if (criteria.areaMin != null && r.max < criteria.areaMin) return false;
      if (criteria.areaMax != null && r.min > criteria.areaMax) return false;
    }
    if (criteria.priceMin != null || criteria.priceMax != null) {
      const r = priceRange(n);
      if (!r) return false;
      if (criteria.priceMin != null && r.max < criteria.priceMin) return false;
      if (criteria.priceMax != null && r.min > criteria.priceMax) return false;
    }
    return true;
  });
}

const STATUS_ORDER = { 접수중: 0, 예정: 1, 마감: 2, 일정미정: 3 };

// 마감 임박순: open notices by nearest deadline first, then upcoming by
// start, then closed by most recent end. Unknown dates last.
export function sortNotices(notices, today) {
  return [...notices].sort((a, b) => {
    const sa = STATUS_ORDER[statusOf(a, today)];
    const sb = STATUS_ORDER[statusOf(b, today)];
    if (sa !== sb) return sa - sb;
    const da = dday(a, today);
    const db = dday(b, today);
    if (da == null && db == null) return 0;
    if (da == null) return 1;
    if (db == null) return -1;
    // For closed notices, most recently closed first.
    return statusOf(a, today) === '마감' ? db - da : da - db;
  });
}

// 만원 -> "12.5억" / "8,500만"
export function formatPrice(manwon) {
  if (manwon == null) return '—';
  if (manwon >= 10000) {
    const eok = manwon / 10000;
    return `${Number.isInteger(eok) ? eok : eok.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}억`;
  }
  return `${manwon.toLocaleString('ko-KR')}만`;
}
