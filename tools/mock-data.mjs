// 手元テスト用：通信なしで raw.json を作る（本番では使わない）
import { writeJSON } from '../factory/lib.mjs';
const rnd = (a, b) => Math.floor(a + Math.random() * (b - a));
const fields = ['Medicine', 'Computer Science', 'Engineering', 'Physics and Astronomy', 'Chemistry', 'Social Sciences', 'Materials Science', 'Energy'];
const meta = {}, A = {}, B = {}, JA = {}, JB = {};
for (let i = 1; i <= 600; i++) {
  const id = 'T' + (10000 + i); meta[id] = { name: `Topic number ${i} on something`, field: fields[i % fields.length] };
  const a = rnd(50, 9000); const g = Math.exp((Math.random() - 0.45) * 1.2);
  A[id] = a; B[id] = Math.round(a * g); JA[id] = Math.round(a * Math.random() * 0.08); JB[id] = Math.round(B[id] * Math.random() * 0.08);
}
const FA = {}, FB = {}, FJA = {}, FJB = {};
fields.forEach(f => { FA[f] = rnd(1e5, 9e5); FB[f] = Math.round(FA[f] * (0.9 + Math.random() * .3)); FJA[f] = Math.round(FA[f] * .04); FJB[f] = Math.round(FB[f] * .037); });
const now = new Date().toISOString();
writeJSON('data/research-trend/raw.json', { collectedAt: now, raw: { windows: { aFrom: '2024-09-29', aTo: '2025-09-28', bFrom: '2025-09-29', bTo: '2026-09-29' }, meta, A: { map: A, capped: {} }, B: { map: B, capped: {} }, JA: { map: JA, capped: {} }, JB: { map: JB, capped: { Medicine: 40 } }, FA, FB, FJA, FJB } });
const cs = ['US', 'CN', 'JP', 'DE', 'GB', 'IN', 'KR', 'FR', 'IT', 'CA', 'BR', 'ES', 'AU', 'ID', 'RU', 'NL', 'CH', 'SE', 'IL', 'SG', 'TW', 'PL', 'TR', 'IR', 'MX', 'EG', 'PK', 'SA', 'NO', 'DK'];
const papers = {}, oa = {}, citedBase = {}, top10 = {}, pop = {}, gdp = {}, rd = {}, res = {};
cs.forEach(c => { papers[c] = rnd(8000, 1300000); oa[c] = Math.round(papers[c] * (0.3 + Math.random() * .5)); citedBase[c] = Math.round(papers[c] * .95); top10[c] = Math.round(citedBase[c] * (0.04 + Math.random() * .12)); pop[c] = { value: rnd(5e6, 1.4e9), year: 2024 }; gdp[c] = { value: rnd(2e11, 2.6e13), year: 2024 }; if (c !== 'EG') rd[c] = { value: 0.5 + Math.random() * 4, year: 2022 }; res[c] = { value: rnd(300, 9000), year: 2022 }; });
writeJSON('data/research-value/raw.json', { collectedAt: now, raw: { Y: 2024, YC: 2023, papers, oa, citedBase, top10, pop, gdp, rd, res } });
console.log('mock written');
