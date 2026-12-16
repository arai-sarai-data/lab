// サイト：パンデミック後に消えた研究・残った研究（OpenAlex のトピック別・年別論文数）
import { oaGroupAll, oaShort, round, log } from '../lib.mjs';

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });

const MIN_BASE = 100;   // 2019年の論文数がこれ未満のトピックは、少数の増減で比が大きく動くので除く
const MIN_PEAK = 1000;  // ピークの年の論文数がこれ未満のトピックは「増えた」一覧に入れない
const KEEP = 100;       // 各表に載せる行数

export const meta = {
  id: 'pandemic-afterlife',
  order: 70,
  dataVersion: 1,
  title: L('パンデミックで増えた研究テーマ、その後どうなったか', 'Research Topics That Boomed in the Pandemic: What Happened Next', '疫情期间激增的研究主题，之后如何', '팬데믹 때 늘어난 연구 주제, 그 뒤는 어떻게 됐나', 'Temas de investigación que crecieron con la pandemia: qué pasó después'),
  tagline: L(
    '2020〜2022年に論文が急に増えたテーマのうち、いまも多いものと、ピークから大きく減ったものを並べる。',
    'Among topics whose papers jumped in 2020–2022, which are still going strong and which have fallen far from their peak.',
    '在2020–2022年论文量骤增的主题中，哪些至今仍然很多，哪些已从峰值大幅回落。',
    '2020~2022년에 논문이 급증한 주제 가운데 지금도 많은 것과 정점에서 크게 줄어든 것을 늘어놓는다.',
    'De los temas cuyos artículos se dispararon en 2020–2022, cuáles siguen fuertes y cuáles han caído mucho desde su máximo.'),
  sources: [
    { name: 'OpenAlex (CC0)', url: 'https://openalex.org/' },
  ],
  method: L(
    'OpenAlex で主要な学術誌（is_core）に載った論文（type:article）を、各論文の主なトピック（primary_topic）ごと・出版年ごとに数えた。2019年の論文が100本以上かつピークの年に1,000本以上あるトピックだけを対象にする。「ピーク」は2020〜2022年のうち論文が最も多かった年。「増え方」はピークの年の論文数÷2019年の論文数、「ピークからの変化」は最新年の論文数÷ピークの年の論文数。トピックの分類は OpenAlex の自動判定で、同じ論文が後から別のトピックに分類し直されることがある。トピック名は英語のまま載せている。',
    'We count articles (OpenAlex type:article) in core journals (is_core) by each paper\'s primary topic and publication year. Only topics with at least 100 papers in 2019 and at least 1,000 at the peak are included. "Peak" is the year with the most papers among 2020–2022. "Growth" is peak-year papers divided by 2019 papers; "vs peak" is latest-year papers divided by peak-year papers. Topic assignment is OpenAlex\'s automatic classification and papers can be reassigned later. Topic names are shown in English.',
    '统计 OpenAlex 中主要期刊（is_core）上的论文（type:article），按每篇论文的主要主题（primary_topic）和出版年份计数。只纳入2019年论文数不少于100篇且峰值年不少于1,000篇的主题。“峰值”为2020–2022年中论文最多的一年。“增长倍数”＝峰值年论文数÷2019年论文数，“较峰值”＝最新年论文数÷峰值年论文数。主题归类来自 OpenAlex 的自动判定，论文可能被重新归类。主题名称保留英文。',
    'OpenAlex에서 주요 학술지(is_core)에 실린 논문(type:article)을 논문별 주요 주제(primary_topic)와 출판 연도별로 셌습니다. 2019년 논문이 100편 이상이고 정점 연도에 1,000편 이상인 주제만 대상입니다. “정점”은 2020~2022년 중 논문이 가장 많은 해, “증가 배수”는 정점 연도 논문 수÷2019년 논문 수, “정점 대비”는 최신 연도 논문 수÷정점 연도 논문 수입니다. 주제 분류는 OpenAlex의 자동 판정이라 나중에 바뀔 수 있습니다. 주제 이름은 영어로 표시합니다.',
    'Se cuentan los artículos (OpenAlex type:article) de revistas principales (is_core) por tema principal (primary_topic) y año de publicación. Solo temas con al menos 100 artículos en 2019 y 1.000 en el máximo. «Máximo» es el año con más artículos entre 2020 y 2022. «Crecimiento» = artículos del año máximo ÷ artículos de 2019; «vs. máximo» = artículos del último año ÷ artículos del año máximo. La asignación de temas es la clasificación automática de OpenAlex y puede cambiar. Los nombres de los temas se muestran en inglés.'),
};

const T = 'type:article,primary_location.source.is_core:true';
const YEARS = [2019, 2020, 2021, 2022, 2023, 2024];

export async function collect() {
  const byYear = {};
  for (const y of YEARS) {
    log('topics', y);
    const g = await oaGroupAll(`publication_year:${y},${T}`, 'primary_topic.id');
    byYear[y] = g.map(x => ({ id: oaShort(x.key), name: x.key_display_name, n: x.count }));
  }
  return { years: YEARS, byYear };
}

export async function mock() {
  const byYear = {};
  const N = 320;
  for (const y of YEARS) byYear[y] = [];
  for (let i = 0; i < N; i++) {
    const base = 1100 + (i * 137 % 900);
    const pandemic = i % 3 === 0;
    for (const [k, y] of YEARS.entries()) {
      let f = 1 + k * 0.03;
      if (pandemic) f = k === 0 ? 1 : k <= 3 ? 1 + 1.2 * k : Math.max(1.2, 4.6 - (k - 3) * 1.5);
      byYear[y].push({ id: 'T' + (10000 + i), name: (pandemic ? 'Covid topic ' : 'Steady topic ') + i, n: Math.round(base * f) });
    }
  }
  return { years: YEARS, byYear };
}

export function build(raw) {
  const first = raw.years[0], last = raw.years[raw.years.length - 1];
  const peakYears = raw.years.filter(y => y >= 2020 && y <= 2022);
  const maps = {};
  for (const y of raw.years) maps[y] = Object.fromEntries((raw.byYear[y] || []).map(x => [x.id, x]));
  const rows = [];
  for (const t of (raw.byYear[first] || [])) {
    if (t.n < MIN_BASE) continue;
    let pk = peakYears[0];
    for (const y of peakYears) if ((maps[y][t.id]?.n || 0) > (maps[pk][t.id]?.n || 0)) pk = y;
    const nPeak = maps[pk][t.id]?.n || 0, nLast = maps[last][t.id]?.n || 0;
    rows.push({
      key: t.id, topic: t.name, url: `https://openalex.org/topics/${t.id}`,
      base: t.n, peakYear: String(pk), peak: nPeak, last: nLast,
      growth: round(nPeak / t.n, 2), vsPeak: round(nLast / (nPeak || 1) * 100, 1), vsBase: round(nLast / t.n, 2),
    });
  }
  const sum = y => (raw.byYear[y] || []).reduce((s, x) => s + x.n, 0);
  const worldRatio = round(sum(last) / (sum(first) || 1), 2);
  const surged = rows.filter(r => r.growth >= 1.5 && r.peak >= MIN_PEAK);
  const cT = { key: 'topic', type: 'text', link: 'url', label: L('トピック（英語名）', 'Topic', '主题（英文名）', '주제(영어 이름)', 'Tema') };
  const cB = { key: 'base', type: 'num', noOutlier: true, label: L(`${first}年の論文数`, `Papers ${first}`, `${first}年论文数`, `${first}년 논문 수`, `Artículos ${first}`) };
  const cY = { key: 'peakYear', type: 'text', label: L('ピークの年', 'Peak year', '峰值年', '정점 연도', 'Año máximo') };
  const cK = { key: 'peak', type: 'num', noOutlier: true, label: L('ピークの年の論文数', 'Papers at peak', '峰值年论文数', '정점 연도 논문 수', 'Artículos en el máximo') };
  const cL = { key: 'last', type: 'num', noOutlier: true, label: L(`${last}年の論文数`, `Papers ${last}`, `${last}年论文数`, `${last}년 논문 수`, `Artículos ${last}`) };
  const cG = { key: 'growth', type: 'num', digits: 2, label: L(`増え方（ピーク÷${first}年）`, `Growth (peak ÷ ${first})`, `增长倍数（峰值÷${first}年）`, `증가 배수(정점÷${first}년)`, `Crecimiento (máx ÷ ${first})`) };
  const cV = { key: 'vsPeak', type: 'num', digits: 1, label: L('ピークからの変化（最新年÷ピーク、%）', 'Latest vs peak (%)', '较峰值（最新年÷峰值，%）', '정점 대비(최신÷정점, %)', 'Último año vs. máximo (%)') };
  const cols = [cT, cB, cY, cK, cL, cG, cV];
  const top = (arr, key, dir) => arr.slice().sort((a, b) => (a[key] - b[key]) * dir).slice(0, KEEP).map(r => ({ ...r }));
  return {
    period: L(`${first}〜${last}年の論文`, `Papers ${first}–${last}`, `${first}–${last}年的论文`, `${first}~${last}년 논문`, `Artículos ${first}–${last}`),
    stats: { topics: rows.length, surged: surged.length, worldRatio, first, last },
    views: [
      { id: 'faded', title: L('ピークから大きく減ったテーマ', 'Topics that fell far from their peak', '较峰值大幅回落的主题', '정점에서 크게 줄어든 주제', 'Temas que cayeron mucho desde el máximo'), desc: L(`${first}年から1.5倍以上に増えたテーマのうち、最新年の論文数がピークの年に比べて少ない順。全体の論文数は${first}年の${worldRatio}倍。`, `Topics that grew at least 1.5× from ${first}, ordered by how far the latest year sits below the peak. All papers combined: ${worldRatio}× the ${first} level.`, `在比${first}年增长至少1.5倍的主题中，按最新年论文数相对峰值下降最多排序。全部论文为${first}年的${worldRatio}倍。`, `${first}년보다 1.5배 이상 늘어난 주제 중 최신 연도가 정점보다 많이 줄어든 순. 전체 논문은 ${first}년의 ${worldRatio}배.`, `Temas que crecieron al menos 1,5× desde ${first}, ordenados por cuánto está el último año por debajo del máximo. Total de artículos: ${worldRatio}× el nivel de ${first}.`), columns: cols, rows: top(surged, 'vsPeak', 1), sort: { key: 'vsPeak', dir: 1 }, minRows: 8 },
      { id: 'stayed', title: L('ピークの後も多いまま残ったテーマ', 'Topics that stayed high after the peak', '峰值后仍保持高位的主题', '정점 뒤에도 많이 남은 주제', 'Temas que se mantuvieron altos tras el máximo'), desc: L(`${first}年から1.5倍以上に増えたテーマのうち、最新年の論文数がピークの年に近い（または超えた）順。`, `Topics that grew at least 1.5× from ${first}, ordered by how close (or above) the latest year is to the peak.`, `在比${first}年增长至少1.5倍的主题中，按最新年论文数最接近（或超过）峰值排序。`, `${first}년보다 1.5배 이상 늘어난 주제 중 최신 연도가 정점에 가깝거나 넘은 순.`, `Temas que crecieron al menos 1,5× desde ${first}, ordenados por la cercanía (o superación) del máximo en el último año.`), columns: cols, rows: top(surged, 'vsPeak', -1), sort: { key: 'vsPeak', dir: -1 }, minRows: 8 },
      { id: 'surge', title: L('いちばん急に増えたテーマ', 'Fastest-growing topics', '增长最快的主题', '가장 급증한 주제', 'Temas de mayor crecimiento'), desc: L(`${first}年に比べてピークの年に何倍になったか。`, `How many times larger the peak year was than ${first}.`, `峰值年相对${first}年增长了多少倍。`, `${first}년 대비 정점 연도에 몇 배가 됐는가.`, `Cuántas veces mayor fue el año máximo que ${first}.`), columns: cols, rows: top(surged, 'growth', -1), sort: { key: 'growth', dir: -1 } },
    ],
  };
}

export function selfCheck(out, add) {
  const s = out.stats;
  if (!(s.worldRatio > 0.6 && s.worldRatio < 3)) add('error', `全体の論文数の比 ${s.worldRatio} が不自然。集計の誤りを疑う`);
  if (!(s.topics > 300)) add('error', `対象のトピックが ${s.topics} 件しかない。取得の打ち切りを疑う`);
  const g = out.views.find(v => v.id === 'surge').rows;
  if (!g.some(r => /covid|sars-cov|coronavirus|pandemic/i.test(r.topic) && r.growth >= 2)) add('warn', 'COVID-19 関連で2倍以上に増えたトピックが見当たらない。年の取り違えを疑う');
}

export function headlines(out) {
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  const f = out.views[0].rows[0];
  const st = out.views[1].rows[0];
  if (!f || !st) return h;
  const s = out.stats;
  for (const lang of Object.keys(h)) h[lang].push({
    ja: `${s.first}年から1.5倍以上に増えたテーマは${s.surged}件。ピークからいちばん減ったのは「${f.topic}」で、最新年はピークの${f.vsPeak}%。`,
    en: `${s.surged} topics grew at least 1.5× from ${s.first}. The biggest fall from peak: "${f.topic}", now at ${f.vsPeak}% of its peak.`,
    zh: `比${s.first}年增长至少1.5倍的主题有${s.surged}个。较峰值回落最多的是“${f.topic}”，最新年仅为峰值的${f.vsPeak}%。`,
    ko: `${s.first}년보다 1.5배 이상 늘어난 주제는 ${s.surged}개. 정점에서 가장 많이 줄어든 것은 “${f.topic}”로 최신 연도는 정점의 ${f.vsPeak}%.`,
    es: `${s.surged} temas crecieron al menos 1,5× desde ${s.first}. La mayor caída desde el máximo: «${f.topic}», ahora al ${f.vsPeak}% del máximo.`,
  }[lang]);
  return h;
}
