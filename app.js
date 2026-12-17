import {
  KINDS,
  statusOf,
  dday,
  priceRange,
  areaRange,
  filterNotices,
  sortNotices,
  formatPrice,
} from './lib/core.js';

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let notices = [];

function criteria() {
  const numOrNull = (id, scale = 1) => {
    const v = $(id).value.trim();
    return v === '' ? null : Number(v) * scale;
  };
  return {
    query: $('q').value,
    region: $('region').value,
    kind: $('kind').value,
    status: $('status').value,
    areaMin: numOrNull('area-min'),
    areaMax: numOrNull('area-max'),
    priceMin: numOrNull('price-min', 10000), // 억 -> 만원
    priceMax: numOrNull('price-max', 10000),
  };
}

function badge(notice) {
  const status = statusOf(notice, today);
  const cls = status === '접수중' ? 'open' : status === '예정' ? 'soon' : 'closed';
  const d = dday(notice, today);
  const ddayText =
    status === '접수중' && d != null ? ` <span class="dday">${d === 0 ? '오늘 마감' : `D-${d}`}</span>` : '';
  return `<span class="badge ${cls}">${status}</span>${ddayText}`;
}

function scheduleRows(n) {
  const items = [
    ['모집공고일', n.announceDate],
    ['특별공급', n.specialDate],
    ['1순위', n.rank1Date],
    ['2순위', n.rank2Date],
    ['접수기간', n.receptionStart && n.receptionEnd ? `${n.receptionStart} ~ ${n.receptionEnd}` : n.receptionStart || n.receptionEnd],
    ['당첨자 발표', n.winnerDate],
    ['계약기간', n.contractStart && n.contractEnd ? `${n.contractStart} ~ ${n.contractEnd}` : null],
    ['입주예정', n.moveIn ? `${n.moveIn.slice(0, 4)}년 ${Number(n.moveIn.slice(4, 6))}월` : null],
  ].filter(([, v]) => v);
  return `<dl class="schedule">${items.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}

function houseTypeTable(n) {
  if (!n.houseTypes.length) return '<p class="meta-line">주택형 정보가 아직 없습니다.</p>';
  const rows = n.houseTypes
    .map(
      (t) => `<tr><td>${esc(t.type)}</td><td>${t.area ?? '—'}</td><td>${t.generalUnits ?? '—'}</td>` +
        `<td>${t.specialUnits ?? '—'}</td><td>${t.totalUnits ?? '—'}</td><td>${formatPrice(t.topPrice)}</td></tr>`,
    )
    .join('');
  return `<table><thead><tr><th>주택형</th><th>면적㎡</th><th>일반</th><th>특별</th><th>계</th><th>최고 분양가</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function competitionBlock(n) {
  let html = '';
  if (n.competition.length) {
    const rows = n.competition
      .map((c) => `<tr><td>${esc(c.type)}</td><td>${c.rank ?? '—'}순위</td><td>${esc(c.residence)}</td><td>${c.applicants?.toLocaleString('ko-KR') ?? '—'}</td><td>${esc(c.rate)}</td></tr>`)
      .join('');
    html += `<h3>경쟁률</h3><table><thead><tr><th>주택형</th><th>순위</th><th>거주지역</th><th>신청자</th><th>경쟁률</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  if (n.winningScores.length) {
    const rows = n.winningScores
      .map((s) => `<tr><td>${esc(s.type)}</td><td>${esc(s.residence)}</td><td>${s.lowest ?? '—'}</td><td>${s.average ?? '—'}</td><td>${s.highest ?? '—'}</td></tr>`)
      .join('');
    html += `<h3>당첨 가점</h3><table><thead><tr><th>주택형</th><th>거주지역</th><th>최저</th><th>평균</th><th>최고</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  return html;
}

function card(n) {
  const price = priceRange(n);
  const area = areaRange(n);
  const summary = [
    n.region,
    n.totalUnits ? `${n.totalUnits.toLocaleString('ko-KR')}세대` : null,
    area ? `${area.min}~${area.max}㎡` : null,
    price ? `${formatPrice(price.min)}~${formatPrice(price.max)}` : null,
    n.receptionEnd ? `접수 마감 ${n.receptionEnd}` : null,
  ].filter(Boolean).join(' · ');
  return `<article class="card">
    <div class="card-head"><h2>${esc(n.name)}</h2>${badge(n)}<span class="badge">${esc(n.kindLabel)}</span></div>
    <p class="meta-line">${esc(summary)}</p>
    <p class="meta-line">${esc(n.address || '')}${n.builder ? ` · ${esc(n.builder)}` : ''}</p>
    <details><summary>상세 보기</summary>
      ${scheduleRows(n)}${houseTypeTable(n)}${competitionBlock(n)}
      ${n.noticeUrl ? `<p><a href="${esc(n.noticeUrl)}" rel="noopener">원본 공고 보기</a>${n.homepage ? ` · <a href="${esc(n.homepage)}" rel="noopener">분양 홈페이지</a>` : ''}</p>` : ''}
    </details>
  </article>`;
}

function render() {
  const list = sortNotices(filterNotices(notices, criteria(), today), today);
  $('count').textContent = `${list.length}건 (전체 ${notices.length}건, 마감 임박순)`;
  $('list').innerHTML = list.map(card).join('');
  $('empty').hidden = list.length > 0;
}

async function init() {
  const res = await fetch('data/notices.json');
  const data = await res.json();
  notices = data.notices || [];
  $('sample-banner').hidden = !data.sample;
  $('meta').textContent = data.generatedAt
    ? `데이터 기준 ${new Date(data.generatedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`
    : '';
  const regions = [...new Set(notices.map((n) => n.region).filter(Boolean))].sort();
  $('region').innerHTML =
    '<option value="">전체 지역</option>' + regions.map((r) => `<option>${esc(r)}</option>`).join('');
  $('kind').innerHTML =
    '<option value="">전체 유형</option>' +
    Object.entries(KINDS).map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
  for (const id of ['q', 'region', 'kind', 'status', 'area-min', 'area-max', 'price-min', 'price-max']) {
    $(id).addEventListener('input', render);
  }
  render();
}

init().catch((err) => {
  $('count').textContent = `데이터를 불러오지 못했습니다: ${err.message}`;
});
