// サイト工場：collect（公開データを集める）→ build（多言語のページを作る）→ critic（自己点検）
// 使い方: node factory/run.mjs [collect|build|critic|all] [--only=<id>] [--mock]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LANGS, ROOT, log, stats, readJSON, writeJSON } from './lib.mjs';
import { checkSite } from './critic.mjs';

const args = process.argv.slice(2);
const cmd = args.find(a => !a.startsWith('--')) || 'all';
const only = (args.find(a => a.startsWith('--only=')) || '').slice(7);
const MOCK = args.includes('--mock');
const MISSING = args.includes('--missing');  // データがまだ無いサイトだけ集める（新サイト追加時）
export const BASE = (process.env.SITE_BASE || 'https://arai-sarai-data.github.io/lab/').replace(/\/?$/, '/');
const DATA = path.join(ROOT, 'data'), DIST = path.join(ROOT, 'dist');

export const UI = {
  brand: { ja: '洗いざらい研究所', en: 'Arai-Sarai Lab', zh: '洗井研究所', ko: '아라이사라이 연구소', es: 'Laboratorio Arai-Sarai' },
  brandSub: { ja: '公開データを組み合わせて、まだ誰も並べていない順位を出す', en: 'Combining open data into rankings nobody has lined up before', zh: '组合公开数据，做出还没人排过的排名', ko: '공개 데이터를 조합해 아직 아무도 만들지 않은 순위를 냅니다', es: 'Combinamos datos abiertos en clasificaciones que nadie había hecho' },
  updated: { ja: '更新', en: 'Updated', zh: '更新', ko: '업데이트', es: 'Actualizado' },
  period: { ja: '対象', en: 'Period', zh: '对象', ko: '대상', es: 'Periodo' },
  search: { ja: '絞り込み', en: 'Filter', zh: '筛选', ko: '검색', es: 'Filtrar' },
  share: { ja: 'Xで共有', en: 'Share on X', zh: '分享到X', ko: 'X에 공유', es: 'Compartir en X' },
  csv: { ja: 'CSV', en: 'CSV', zh: 'CSV', ko: 'CSV', es: 'CSV' },
  method: { ja: '数え方', en: 'Method', zh: '统计方法', ko: '집계 방법', es: 'Metodología' },
  sources: { ja: '出典', en: 'Sources', zh: '来源', ko: '출처', es: 'Fuentes' },
  rank: { ja: '順位', en: 'Rank', zh: '排名', ko: '순위', es: 'Pos.' },
  rankNote: { ja: '▲▼は前回の更新からの順位の変化', en: '▲▼ = rank change since last update', zh: '▲▼为与上次更新相比的名次变化', ko: '▲▼는 지난 업데이트 대비 순위 변화', es: '▲▼ = cambio de posición desde la última actualización' },
  newEntry: { ja: '新', en: 'NEW', zh: '新', ko: '신규', es: 'NUEVO' },
  quality: { ja: '自己点検', en: 'Self-check', zh: '自检', ko: '자체 점검', es: 'Autocontrol' },
  qualityOk: { ja: '合格', en: 'passed', zh: '通过', ko: '통과', es: 'superado' },
  qualityWarn: { ja: '要確認', en: 'needs review', zh: '待确认', ko: '확인 필요', es: 'por revisar' },
  allSites: { ja: 'ほかの調べもの', en: 'More from the lab', zh: '更多研究', ko: '다른 조사', es: 'Más del laboratorio' },
  noJs: { ja: '表を表示するには JavaScript を有効にしてください。', en: 'Enable JavaScript to see the tables.', zh: '请启用 JavaScript 以查看表格。', ko: '표를 보려면 JavaScript를 켜 주세요.', es: 'Activa JavaScript para ver las tablas.' },
  license: { ja: '数字は出典の公開データから自動で計算しています。誤りに気づいたら GitHub の Issue へ。', en: 'All figures are computed automatically from the open data cited. Spotted an error? Open a GitHub issue.', zh: '所有数字均由所列公开数据自动计算。发现错误请提交 GitHub Issue。', ko: '모든 수치는 출처 공개 데이터로 자동 계산합니다. 오류는 GitHub Issue로 알려 주세요.', es: 'Todas las cifras se calculan automáticamente con los datos abiertos citados. ¿Un error? Abre un issue en GitHub.' },
  hashtag: { ja: '洗いざらい研究所', en: 'AraiSaraiLab', zh: 'AraiSaraiLab', ko: 'AraiSaraiLab', es: 'AraiSaraiLab' },
};
export const LANG_NAME = { ja: '日本語', en: 'English', zh: '中文', ko: '한국어', es: 'Español' };
export const HTML_LANG = { ja: 'ja', en: 'en', zh: 'zh-Hans', ko: 'ko', es: 'es' };

export async function loadSites() {
  const dir = path.join(ROOT, 'factory', 'sites');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.mjs')).sort();
  const sites = [];
  for (const f of files) {
    const m = await import(pathToFileURL(path.join(dir, f)).href);
    if (!m.meta?.id || typeof m.collect !== 'function' || typeof m.build !== 'function') { log('skip (形式違い)', f); continue; }
    if (m.meta.disabled) continue;
    sites.push(m);
  }
  return sites.sort((a, b) => (a.meta.order ?? 99) - (b.meta.order ?? 99)).filter(s => !only || s.meta.id === only);
}

async function doCollect(sites) {
  for (const s of sites) {
    // --missing：データが無いか、データの形（meta.dataVersion）が変わったサイトだけ集める
    if (MISSING && (readJSON(path.join(DATA, s.meta.id, 'raw.json'))?.dataVersion ?? 0) === (s.meta.dataVersion ?? 1)) continue;
    const id = s.meta.id, st = { id, ok: false, at: new Date().toISOString() };
    const before = { calls: stats.calls, cost: stats.costUsd, errs: stats.errors.length };
    try {
      log('collect', id);
      const raw = MOCK && s.mock ? await s.mock() : await s.collect();
      writeJSON(path.join(DATA, id, 'raw.json'), { collectedAt: st.at, dataVersion: s.meta.dataVersion ?? 1, raw });
      st.ok = true;
    } catch (e) {
      st.error = String(e.message || e).slice(0, 500);
      log('collect FAILED', id, st.error);
    }
    st.calls = stats.calls - before.calls; st.costUsd = +(stats.costUsd - before.cost).toFixed(5);
    st.errors = stats.errors.slice(before.errs);
    writeJSON(path.join(DATA, id, 'status.json'), st);
  }
}

const regionNames = {};
export function countryName(code, lang) {
  try { regionNames[lang] ||= new Intl.DisplayNames([HTML_LANG[lang]], { type: 'region' }); return regionNames[lang].of(code) || code; } catch { return code; }
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function rankRows(view, prevView) {
  const k = view.sort.key, dir = view.sort.dir;
  const rows = view.rows.filter(r => r[k] != null).sort((a, b) => (a[k] - b[k]) * dir || String(a.key).localeCompare(String(b.key)));
  const prev = {};
  (prevView?.rows || []).forEach(r => { prev[r.key] = r._rank; });
  rows.forEach((r, i) => { r._rank = i + 1; r._prev = prev[r.key] ?? null; });
  view.rows = rows;
  view.hasPrev = !!prevView;
}

function pageHTML(tpl, { lang, site, out, heads, siteList, status, collectedAt, quality }) {
  const m = site.meta, url = `${BASE}${m.id}/${lang === 'ja' ? '' : lang + '/'}`;
  const alt = LANGS.map(l => `<link rel="alternate" hreflang="${HTML_LANG[l]}" href="${BASE}${m.id}/${l === 'ja' ? '' : l + '/'}">`).join('\n');
  const langNav = LANGS.map(l => l === lang ? `<b>${LANG_NAME[l]}</b>` : `<a href="${BASE}${m.id}/${l === 'ja' ? '' : l + '/'}" hreflang="${HTML_LANG[l]}">${LANG_NAME[l]}</a>`).join('');
  const others = siteList.filter(s => s.id !== m.id).map(s => `<li><a href="${BASE}${s.id}/${lang === 'ja' ? '' : lang + '/'}">${esc(s.title[lang])}</a></li>`).join('');
  const page = {
    lang, id: m.id, base: BASE, url, dataUrl: `${BASE}${m.id}/data.json`, title: m.title[lang], ui: Object.fromEntries(Object.entries(UI).map(([k, v]) => [k, v[lang]])),
  };
  const repl = {
    LANG: HTML_LANG[lang], TITLE: esc(m.title[lang]), DESC: esc(m.tagline[lang]), URL: url, ALT: alt, LANGNAV: langNav,
    BRAND: esc(UI.brand[lang]), HUB: `${BASE}${lang === 'ja' ? '' : lang + '/'}`, PERIOD: esc(out.period?.[lang] || ''), UPDATED: esc((collectedAt || '').slice(0, 10)),
    HEADS: heads[lang].map(h => `<li>${esc(h)}</li>`).join(''), METHOD: esc(m.method[lang]),
    SOURCES: m.sources.map(s => `<a href="${s.url}" rel="noopener">${esc(s.name)}</a>`).join(' / '),
    OTHERS: others, NOJS: esc(UI.noJs[lang]), LICENSE: esc(UI.license[lang]),
    QUALITY: `<a href="${BASE}quality/">${esc(UI.quality[lang])}：${esc(quality.ok ? UI.qualityOk[lang] : UI.qualityWarn[lang])}</a>`,
    HUB_ROOT: BASE, PAGE: JSON.stringify(page).replace(/</g, '\\x3c'),
    UI_METHOD: esc(UI.method[lang]), UI_SOURCES: esc(UI.sources[lang]), UI_UPDATED: esc(UI.updated[lang]), UI_PERIOD: esc(UI.period[lang]), UI_ALL: esc(UI.allSites[lang]),
  };
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in repl ? repl[k] : `{{${k}}}`));
}

async function doBuild(sites) {
  const tpl = fs.readFileSync(path.join(ROOT, 'factory', 'page.html'), 'utf8');
  const hubTpl = fs.readFileSync(path.join(ROOT, 'factory', 'hub.html'), 'utf8');
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  const siteList = sites.map(s => ({ id: s.meta.id, title: s.meta.title, tagline: s.meta.tagline }));
  const qual = { at: new Date().toISOString(), sites: only ? (readJSON(path.join(DATA, 'critic.json'), {}).sites || {}) : {} };
  const built = [];
  for (const s of sites) {
    const id = s.meta.id;
    const rawFile = readJSON(path.join(DATA, id, 'raw.json'));
    if (!rawFile) { log('build skip（データなし）', id); continue; }
    let out;
    try { out = s.build(rawFile.raw); } catch (e) {
      log('build FAILED', id, e.message);
      writeJSON(path.join(DATA, id, 'build-error.json'), { at: new Date().toISOString(), error: String(e.stack || e) });
      qual.sites[id] = { ok: false, score: 0, errors: 1, warns: 0, findings: [{ level: 'error', msg: `ページを作れなかった: ${e.message}` }], collectedAt: rawFile.collectedAt };
      continue;
    }
    fs.rmSync(path.join(DATA, id, 'build-error.json'), { force: true });
    const prevSnap = readJSON(path.join(DATA, id, 'snapshot.json'));
    const samePrev = prevSnap && prevSnap.collectedAt !== rawFile.collectedAt ? prevSnap : readJSON(path.join(DATA, id, 'snapshot-prev.json'));
    for (const v of out.views) rankRows(v, samePrev?.views?.find(p => p.id === v.id));
    const heads = s.headlines ? s.headlines(out, countryName) : Object.fromEntries(LANGS.map(l => [l, []]));
    const status = readJSON(path.join(DATA, id, 'status.json'), {});
    const quality = checkSite({ site: s, rawFile, out, prev: samePrev, status, LANGS });
    qual.sites[id] = quality;
    // 自己点検で「誤り」が出たサイトは公開しない（怪しい数字を出さない）。自己点検ページにだけ理由を載せる
    if (!quality.ok) { log('NOT PUBLISHED（自己点検で誤り）', id); continue; }
    const snap = { collectedAt: rawFile.collectedAt, builtAt: new Date().toISOString(), period: out.period, stats: out.stats, headlines: heads, views: out.views };
    if (prevSnap && prevSnap.collectedAt !== rawFile.collectedAt) writeJSON(path.join(DATA, id, 'snapshot-prev.json'), prevSnap);
    writeJSON(path.join(DATA, id, 'snapshot.json'), snap);
    const pub = { id, title: s.meta.title, collectedAt: rawFile.collectedAt, period: out.period, stats: out.stats, sources: s.meta.sources, views: out.views };
    writeJSON(path.join(DIST, id, 'data.json'), pub);
    for (const lang of LANGS) {
      const html = pageHTML(tpl, { lang, site: s, out, heads, siteList, collectedAt: rawFile.collectedAt, quality });
      const p = path.join(DIST, id, lang === 'ja' ? '' : lang, 'index.html');
      fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, html);
    }
    built.push({ id, title: s.meta.title, tagline: s.meta.tagline, collectedAt: rawFile.collectedAt, heads, quality });
    log('built', id);
  }
  // ハブ（一覧）
  for (const lang of LANGS) {
    const cards = built.map(b => `<article class="card"><h2><a href="${BASE}${b.id}/${lang === 'ja' ? '' : lang + '/'}">${esc(b.title[lang])}</a></h2><p>${esc(b.tagline[lang])}</p><ul>${b.heads[lang].slice(0, 2).map(h => `<li>${esc(h)}</li>`).join('')}</ul><p class="meta">${esc(UI.updated[lang])} ${esc(b.collectedAt.slice(0, 10))} · ${esc(UI.quality[lang])}：${esc(b.quality.ok ? UI.qualityOk[lang] : UI.qualityWarn[lang])}</p></article>`).join('\n');
    const alt = LANGS.map(l => `<link rel="alternate" hreflang="${HTML_LANG[l]}" href="${BASE}${l === 'ja' ? '' : l + '/'}">`).join('\n');
    const nav = LANGS.map(l => l === lang ? `<b>${LANG_NAME[l]}</b>` : `<a href="${BASE}${l === 'ja' ? '' : l + '/'}" hreflang="${HTML_LANG[l]}">${LANG_NAME[l]}</a>`).join('');
    const html = hubTpl.replace(/\{\{(\w+)\}\}/g, (_, k) => ({ LANG: HTML_LANG[lang], BRAND: esc(UI.brand[lang]), SUB: esc(UI.brandSub[lang]), CARDS: cards, ALT: alt, LANGNAV: nav, URL: `${BASE}${lang === 'ja' ? '' : lang + '/'}`, LICENSE: esc(UI.license[lang]), QUALITY: `<a href="${BASE}quality/">${esc(UI.quality[lang])}</a>`, COUNT: String(built.length), CSS: `${BASE}style.css` }[k] ?? ''));
    const p = path.join(DIST, lang === 'ja' ? '' : lang, 'index.html');
    fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, html);
  }
  // 自己点検の公開ページ
  writeJSON(path.join(DATA, 'critic.json'), qual);
  const q = qual;
  const qhtml = `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>自己点検 / Self-check — ${esc(UI.brand.ja)}</title><link rel="stylesheet" href="${BASE}style.css"><body><main class="wrap"><p><a href="${BASE}">${esc(UI.brand.ja)}</a></p><h1>自己点検 / Self-check</h1><p>毎回の更新で、数字の欠け・急な変化・極端な値・翻訳漏れを機械で点検した結果。 / Automatic checks run on every update.</p>${q ? Object.entries(q.sites).map(([id, r]) => `<h2>${esc(id)} — ${r.ok ? '合格 / passed' : '要確認 / needs review'}（${r.score}）</h2><ul>${r.findings.map(f => `<li class="${f.level}">[${f.level}] ${esc(f.msg)}</li>`).join('') || '<li>指摘なし / no findings</li>'}</ul>`).join('') : '<p>まだ点検していません。</p>'}<p class="meta">${esc(q?.at || '')}</p></main></body></html>`;
  fs.mkdirSync(path.join(DIST, 'quality'), { recursive: true }); fs.writeFileSync(path.join(DIST, 'quality', 'index.html'), qhtml);
  fs.copyFileSync(path.join(ROOT, 'factory', 'style.css'), path.join(DIST, 'style.css'));
  fs.copyFileSync(path.join(ROOT, 'factory', 'app.js'), path.join(DIST, 'app.js'));
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
  fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
  const urls = [''].concat(LANGS.filter(l => l !== 'ja').map(l => l + '/')).concat(built.flatMap(b => LANGS.map(l => `${b.id}/${l === 'ja' ? '' : l + '/'}`)));
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${BASE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  writeJSON(path.join(DIST, 'sites.json'), built.map(b => ({ id: b.id, title: b.title, collectedAt: b.collectedAt, headlines: b.heads, quality: b.quality })));
}

const sites = await loadSites();
if (cmd === 'collect' || cmd === 'all') await doCollect(sites);
if (cmd === 'build' || cmd === 'all') await doBuild(sites);
log('done', JSON.stringify({ calls: stats.calls, costUsd: +stats.costUsd.toFixed(4), errors: stats.errors.length }));
if (stats.errors.length) stats.errors.slice(0, 20).forEach(e => log('  err', e));
