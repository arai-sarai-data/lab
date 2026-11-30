// 共通部品：公開APIの取得（再試行・キャッシュ・費用記録）と多言語の定数
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LANGS = ['ja', 'en', 'zh', 'ko', 'es'];
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MAILTO = 'arai-sarai-data@proton.me';

export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export const stats = { calls: 0, costUsd: 0, errors: [] };

// 取得：429/5xx は待って再試行。失敗は stats.errors に残す（自己批判の材料）
export async function getJSON(url, { tries = 4 } = {}) {
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': `arai-sarai-lab (mailto:${MAILTO})` } });
      stats.calls++;
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) { const t = await r.text(); throw Object.assign(new Error(`HTTP ${r.status}: ${t.slice(0, 200)}`), { fatal: true }); }
      const j = await r.json();
      // OpenAlex は誤った・相性の悪い絞り込みを黙って無視して全件（約3億件）を返すことがある。1億件を超えたら止める
      if (/openalex/.test(url) && /filter=/.test(url) && j?.meta?.count > 1e8) throw Object.assign(new Error(`絞り込みが無視された疑い（${j.meta.count}件）`), { fatal: true });
      const c = j?.meta?.cost_usd ?? j?.meta?.x_query?.cost_usd; if (c) stats.costUsd += c;
      return j;
    } catch (e) {
      if (e.fatal || i === tries) { stats.errors.push(`${url.replace(/api_key=[^&]+/, 'api_key=***')} → ${e.message}`); throw e; }
      await sleep(1500 * i * i);
    }
  }
}

// ---------- OpenAlex ----------
const OA = 'https://api.openalex.org';
function oaUrl(p, params) {
  const q = new URLSearchParams({ ...params, mailto: MAILTO });
  if (process.env.OPENALEX_API_KEY) q.set('api_key', process.env.OPENALEX_API_KEY);
  return `${OA}${p}?${q}`;
}
// group_by を取る。キーあり：カーソルで全件。キーなし：1回で最大200件（OpenAlex の仕様でページ送り不可）。
// 戻り値の配列には capped（200件で打ち切られたか）と minCount（打ち切り時の最小件数）が付く。
export const HAS_KEY = !!process.env.OPENALEX_API_KEY;
export async function oaGroupAll(filter, groupBy, { max = 20000 } = {}) {
  const out = [];
  if (!HAS_KEY) {
    const j = await getJSON(oaUrl('/works', { filter, group_by: groupBy, per_page: 200 }));
    out.push(...(j.group_by || []).filter(x => x.key && x.key !== 'unknown'));
    out.capped = (j.group_by || []).length >= 200;
    out.minCount = out.length ? Math.min(...out.map(x => x.count)) : 0;
    await sleep(120);
    return out;
  }
  let cursor = '*';
  while (cursor && out.length < max) {
    const j = await getJSON(oaUrl('/works', { filter, group_by: groupBy, per_page: 100, cursor }));
    const g = (j.group_by || []).filter(x => x.key && x.key !== 'unknown');
    out.push(...g);
    cursor = j.meta?.next_cursor || null;
    if (!(j.group_by || []).length) break;
    await sleep(120);
  }
  out.capped = false; out.minCount = 0;
  return out;
}
export async function oaCount(filter) {
  const j = await getJSON(oaUrl('/works', { filter, per_page: 1, select: 'id' }));
  return j.meta.count;
}
export async function oaListAll(entity, params, { max = 10000 } = {}) {
  const out = [];
  if (!HAS_KEY) {  // キーなし：page 番号で送る（1万件まで）
    for (let page = 1; out.length < max && page <= 50; page++) {
      const j = await getJSON(oaUrl(`/${entity}`, { ...params, per_page: 200, page }));
      out.push(...(j.results || []));
      if ((j.results || []).length < 200) break;
      await sleep(120);
    }
    return out;
  }
  let cursor = '*';
  while (cursor && out.length < max) {
    const j = await getJSON(oaUrl(`/${entity}`, { ...params, per_page: 100, cursor }));
    out.push(...(j.results || []));
    cursor = j.meta?.next_cursor || null;
    if (!(j.results || []).length) break;
    await sleep(120);
  }
  return out;
}
export const oaShort = id => String(id).split('/').pop();

// ---------- 世界銀行（キー不要） ----------
// 各国の「最新の空でない値」を ISO2 → {value, year} で返す
export async function worldBank(indicator) {
  const j = await getJSON(`https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&per_page=20000&mrnev=1`);
  const rows = Array.isArray(j) ? j[1] || [] : [];
  const m = {};
  for (const r of rows) {
    if (r.value == null || !r.country?.id || !/^[A-Z]{2}$/.test(r.country.id)) continue;
    // 注意：country/all では mrnev=1 が効かず全年が新しい順に返ることがある。上書きせず最新の年だけを残す
    const y = Number(r.date);
    if (!m[r.country.id] || y > m[r.country.id].year) m[r.country.id] = { value: r.value, year: y };
  }
  return m;
}

// ---------- 日付 ----------
export const ymd = d => d.toISOString().slice(0, 10);
export function monthsAgo(n, from = new Date()) { const d = new Date(from); d.setUTCMonth(d.getUTCMonth() - n); return d; }

// ---------- ファイル ----------
export function readJSON(p, fallback = null) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } }
export function writeJSON(p, v) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 1)); }

// ---------- 数値 ----------
export const round = (x, d = 1) => (x == null || !isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

// OpenAlex の分野名（26分野）の翻訳
export const FIELD_I18N = {
  'Agricultural and Biological Sciences': ['農学・生物学', '农业与生物科学', '농업·생물학', 'Ciencias agrícolas y biológicas'],
  'Arts and Humanities': ['人文学・芸術', '艺术与人文', '예술·인문학', 'Artes y humanidades'],
  'Biochemistry, Genetics and Molecular Biology': ['生化学・遺伝学・分子生物学', '生物化学、遗传学与分子生物学', '생화학·유전학·분자생물학', 'Bioquímica, genética y biología molecular'],
  'Business, Management and Accounting': ['経営・会計', '商业、管理与会计', '경영·회계', 'Negocios, gestión y contabilidad'],
  'Chemical Engineering': ['化学工学', '化学工程', '화학공학', 'Ingeniería química'],
  'Chemistry': ['化学', '化学', '화학', 'Química'],
  'Computer Science': ['計算機科学', '计算机科学', '컴퓨터과학', 'Informática'],
  'Decision Sciences': ['意思決定科学', '决策科学', '의사결정과학', 'Ciencias de la decisión'],
  'Earth and Planetary Sciences': ['地球惑星科学', '地球与行星科学', '지구·행성과학', 'Ciencias de la Tierra y planetarias'],
  'Economics, Econometrics and Finance': ['経済・金融', '经济学、计量经济学与金融', '경제·금융', 'Economía y finanzas'],
  'Energy': ['エネルギー', '能源', '에너지', 'Energía'],
  'Engineering': ['工学', '工程学', '공학', 'Ingeniería'],
  'Environmental Science': ['環境科学', '环境科学', '환경과학', 'Ciencias ambientales'],
  'Immunology and Microbiology': ['免疫学・微生物学', '免疫学与微生物学', '면역학·미생물학', 'Inmunología y microbiología'],
  'Materials Science': ['材料科学', '材料科学', '재료과학', 'Ciencia de materiales'],
  'Mathematics': ['数学', '数学', '수학', 'Matemáticas'],
  'Medicine': ['医学', '医学', '의학', 'Medicina'],
  'Neuroscience': ['神経科学', '神经科学', '신경과학', 'Neurociencia'],
  'Nursing': ['看護学', '护理学', '간호학', 'Enfermería'],
  'Pharmacology, Toxicology and Pharmaceutics': ['薬理学・毒性学・薬学', '药理学、毒理学与药剂学', '약리학·독성학·약학', 'Farmacología y toxicología'],
  'Physics and Astronomy': ['物理学・天文学', '物理学与天文学', '물리학·천문학', 'Física y astronomía'],
  'Psychology': ['心理学', '心理学', '심리학', 'Psicología'],
  'Social Sciences': ['社会科学', '社会科学', '사회과학', 'Ciencias sociales'],
  'Veterinary': ['獣医学', '兽医学', '수의학', 'Veterinaria'],
  'Dentistry': ['歯学', '牙医学', '치의학', 'Odontología'],
  'Health Professions': ['医療専門職', '卫生专业', '보건의료', 'Profesiones sanitarias'],
};
export function fieldI18n(en) {
  const t = FIELD_I18N[en];
  return t ? { ja: t[0], en, zh: t[1], ko: t[2], es: t[3] } : { ja: en, en, zh: en, ko: en, es: en };
}
