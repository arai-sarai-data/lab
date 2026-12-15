// サイト：企業が書く論文の割合 国別ランキング（OpenAlex）
import { oaGroupAll, oaCount, round, log } from '../lib.mjs';

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });

export const meta = {
  id: 'industry-papers',
  order: 60,
  dataVersion: 1,
  title: L('企業が書く論文の割合 世界ランキング', 'Papers with a Company Author: World Ranking', '企业作者参与的论文比例 世界排名', '기업 저자가 참여한 논문 비율 세계 순위', 'Artículos con autoría de empresas: ranking mundial'),
  tagline: L(
    '各国の論文のうち、企業に所属する研究者が著者に入っているものはどのくらいか。大学中心の国と、企業が研究を担う国の違い。',
    'What share of each country\'s papers has at least one author from a company? Universities carry research in some countries; companies do in others.',
    '各国论文中，有企业研究人员参与署名的占多少？有的国家以大学为主，有的国家企业承担更多研究。',
    '각 나라 논문 가운데 기업 소속 연구자가 저자에 들어간 논문은 얼마나 될까. 대학 중심 국가와 기업이 연구를 맡는 국가의 차이.',
    '¿Qué proporción de los artículos de cada país tiene al menos un autor de una empresa? En unos países investigan sobre todo las universidades; en otros, las empresas.'),
  sources: [
    { name: 'OpenAlex (CC0)', url: 'https://openalex.org/' },
  ],
  method: L(
    'OpenAlex で主要な学術誌（is_core）に載った論文（type:article）を対象に、著者の所属機関の種類が「企業（company）」の著者が1人でもいる論文を数えた。国は著者の所属国で、共著論文は各国に1本ずつ数える。割合は「その国の著者がいる論文のうち、企業所属の著者（国は問わない）が入っている論文」の割合なので、外国企業との共著も含む。所属機関の種類は OpenAlex の自動判定で、病院付属の研究所や公的研究機関は企業に入らない。論文3,000本未満の国は除く。',
    'We count articles (OpenAlex type:article) in core journals (is_core) with at least one author whose affiliation is of type "company". Countries are author countries; a co-authored paper counts once for each country. The share is the proportion of a country\'s papers that include a company-affiliated author from any country, so co-authorship with foreign firms is included. Institution types come from OpenAlex\'s automatic classification; hospitals and public research institutes are not counted as companies. Countries with fewer than 3,000 papers are excluded.',
    '统计 OpenAlex 中主要期刊（is_core）上的论文（type:article），只要有一位作者的所属机构类型为“企业（company）”即计入。国家按作者所属国家统计，合著论文对每个国家各计1篇。比例为该国论文中含有企业所属作者（不论哪个国家）的论文占比，因此包含与外国企业的合著。机构类型来自 OpenAlex 的自动判定，医院和公共研究机构不算企业。论文少于3,000篇的国家不计入。',
    'OpenAlex에서 주요 학술지(is_core)에 실린 논문(type:article) 중 소속 기관 유형이 “기업(company)”인 저자가 한 명이라도 있는 논문을 셌습니다. 국가는 저자 소속 국가이며 공저 논문은 각 나라에 1편씩 셉니다. 비율은 그 나라 논문 중 기업 소속 저자(국가 무관)가 들어간 논문의 비율이라 외국 기업과의 공저도 포함됩니다. 기관 유형은 OpenAlex의 자동 판정이며 병원·공공 연구기관은 기업으로 치지 않습니다. 논문 3,000편 미만 국가는 제외.',
    'Se cuentan los artículos (OpenAlex type:article) de revistas principales (is_core) con al menos un autor cuya afiliación es de tipo «company». El país es el del autor; un artículo en coautoría cuenta una vez por país. La proporción es la de artículos del país que incluyen a un autor de empresa de cualquier país, por lo que se incluyen coautorías con empresas extranjeras. El tipo de institución procede de la clasificación automática de OpenAlex; hospitales y centros públicos de investigación no cuentan como empresas. Se excluyen los países con menos de 3.000 artículos.'),
};

const T = ',type:article,primary_location.source.is_core:true';
const CO = ',authorships.institutions.type:company';
const TREND_COUNTRIES = ['JP', 'US', 'CN', 'DE', 'GB', 'KR'];
const MIN_PAPERS = 3000;

export async function collect() {
  const Y = new Date().getUTCFullYear() - 2;
  const g = async f => Object.fromEntries((await oaGroupAll(f, 'authorships.countries')).map(x => [x.key.split('/').pop(), x.count]));
  log('papers'); const papers = await g(`publication_year:${Y}${T}`);
  log('company'); const company = await g(`publication_year:${Y}${T}${CO}`);
  log('world'); const worldAll = await oaCount(`publication_year:${Y}${T}`);
  const worldCo = await oaCount(`publication_year:${Y}${T}${CO}`);
  const years = [Y - 12, Y - 9, Y - 6, Y - 3, Y];
  const trend = {};
  for (const c of TREND_COUNTRIES) {
    trend[c] = {};
    for (const y of years) {
      log('trend', c, y);
      const n = await oaCount(`publication_year:${y}${T},authorships.countries:${c}`);
      const nc = await oaCount(`publication_year:${y}${T},authorships.countries:${c}${CO}`);
      trend[c][y] = [n, nc];
    }
  }
  return { Y, years, papers, company, worldAll, worldCo, trend };
}

export async function mock() {
  const cs = ['JP', 'US', 'CN', 'DE', 'GB', 'FR', 'KR', 'IN', 'BR', 'IT', 'ES', 'CA', 'AU', 'NL', 'CH'];
  const papers = {}, company = {};
  cs.forEach((c, i) => { papers[c] = 400000 - i * 20000; company[c] = Math.round(papers[c] * (0.04 + (i * 7 % 11) * 0.012)); });
  const Y = 2024, years = [2012, 2015, 2018, 2021, 2024];
  const trend = {};
  for (const c of TREND_COUNTRIES) { trend[c] = {}; years.forEach((y, k) => { trend[c][y] = [100000 + k * 5000, 6000 + k * 400]; }); }
  return { Y, years, papers, company, worldAll: 3000000, worldCo: 250000, trend };
}

export function build(raw) {
  const rows = [];
  for (const [c, n] of Object.entries(raw.papers)) {
    if (n < MIN_PAPERS) continue;
    const k = raw.company[c] || 0;
    rows.push({ key: c, country: c, papers: n, company: k, share: round(k / n * 100, 1) });
  }
  const cC = { key: 'country', type: 'country', label: L('国・地域', 'Country', '国家/地区', '국가·지역', 'País') };
  const cS = { key: 'share', type: 'pct', bar: true, label: L('企業の著者がいる論文の割合', 'Share with a company author', '含企业作者的论文比例', '기업 저자 포함 논문 비율', 'Con autor de empresa') };
  const cK = { key: 'company', type: 'num', noOutlier: true, label: L(`企業の著者がいる論文数（${raw.Y}年）`, `Papers with a company author (${raw.Y})`, `含企业作者的论文数（${raw.Y}年）`, `기업 저자 포함 논문 수(${raw.Y}년)`, `Artículos con autor de empresa (${raw.Y})`) };
  const cP = { key: 'papers', type: 'num', noOutlier: true, label: L('論文数', 'All papers', '论文总数', '논문 수', 'Total de artículos') };
  const cols = [cC, cS, cK, cP];

  const nameCol = { key: 'year', type: 'text', label: L('年', 'Year', '年份', '연도', 'Año') };
  const cn = { JP: L('日本', 'Japan', '日本', '일본', 'Japón'), US: L('米国', 'United States', '美国', '미국', 'EE. UU.'), CN: L('中国', 'China', '中国', '중국', 'China'), DE: L('ドイツ', 'Germany', '德国', '독일', 'Alemania'), GB: L('英国', 'United Kingdom', '英国', '영국', 'Reino Unido'), KR: L('韓国', 'South Korea', '韩国', '한국', 'Corea del Sur') };
  const trendCols = [nameCol, ...TREND_COUNTRIES.map(c => ({ key: c, type: 'pct', digits: 1, label: cn[c] }))];
  const trendRows = raw.years.map(y => {
    const r = { key: String(y), year: String(y) };
    for (const c of TREND_COUNTRIES) { const [n, nc] = raw.trend[c]?.[y] || [0, 0]; r[c] = n ? round(nc / n * 100, 1) : null; }
    return r;
  });

  const world = round(raw.worldCo / (raw.worldAll || 1) * 100, 1);
  return {
    period: L(`${raw.Y}年の論文`, `Papers from ${raw.Y}`, `${raw.Y}年的论文`, `${raw.Y}년 논문`, `Artículos de ${raw.Y}`),
    stats: { countries: rows.length, world, Y: raw.Y },
    views: [
      { id: 'share', title: L('企業の著者がいる論文の割合', 'Share of papers with a company author', '含企业作者的论文比例', '기업 저자 포함 논문 비율', 'Proporción con autor de empresa'), desc: L(`その国の論文のうち、企業所属の著者が1人以上いる論文の割合。世界全体では ${world}%。`, `Share of a country's papers with at least one company-affiliated author. World: ${world}%.`, `该国论文中至少有一位企业所属作者的比例。全球为 ${world}%。`, `그 나라 논문 중 기업 소속 저자가 1명 이상인 논문의 비율. 세계 전체는 ${world}%.`, `Proporción de artículos del país con al menos un autor de empresa. Mundo: ${world}%.`), columns: cols, rows: rows.map(r => ({ ...r })), sort: { key: 'share', dir: -1 }, highlight: 'JP' },
      { id: 'count', title: L('企業の著者がいる論文の数', 'Papers with a company author', '含企业作者的论文数', '기업 저자 포함 논문 수', 'Artículos con autor de empresa'), desc: L('企業所属の著者が入っている論文の数。', 'Number of papers with a company-affiliated author.', '有企业所属作者的论文数量。', '기업 소속 저자가 들어간 논문 수.', 'Número de artículos con un autor de empresa.'), columns: cols, rows: rows.map(r => ({ ...r })), sort: { key: 'company', dir: -1 }, highlight: 'JP' },
      { id: 'years', title: L('年ごとの変化', 'Change over the years', '历年变化', '연도별 변화', 'Evolución por años'), desc: L('主な国の、企業の著者がいる論文の割合の推移。', 'Share of papers with a company author in selected countries.', '主要国家含企业作者论文比例的变化。', '주요 국가의 기업 저자 포함 논문 비율 추이.', 'Evolución de la proporción en países seleccionados.'), columns: trendCols, rows: trendRows, sort: { key: 'year', dir: -1 }, minRows: 5 },
    ],
  };
}

export function selfCheck(out, add) {
  const w = out.stats.world;
  if (!(w > 3 && w < 30)) add('error', `世界全体の企業著者あり論文の割合が ${w}%。集計の誤りを疑う`);
  const jp = out.views[0].rows.find(r => r.country === 'JP');
  if (!jp || jp.papers < 30000 || jp.papers > 400000) add('error', `日本の論文数 ${jp?.papers} は桁がおかしい`);
  else if (!(jp.share > 2 && jp.share < 40)) add('error', `日本の割合 ${jp.share}% はありえない値`);
  for (const r of out.views[0].rows) if (r.company > r.papers) add('error', `${r.country} は企業著者あり論文数が論文数を超えている`);
}

export function headlines(out, names) {
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  const v = out.views[0];
  const sorted = [...v.rows].sort((a, b) => b.share - a.share);
  const i = sorted.findIndex(r => r.country === 'JP');
  const w = out.stats.world;
  for (const lang of Object.keys(h)) {
    const top = names(sorted[0].country, lang);
    const jp = sorted[i];
    if (i >= 0) h[lang].push({
      ja: `企業の著者がいる論文の割合：日本は${jp.share}%で${sorted.length}か国中${i + 1}位（1位は${top}）。世界全体は${w}%。`,
      en: `Papers with a company author: Japan ${jp.share}%, ranked ${i + 1} of ${sorted.length} (No. 1: ${top}). World: ${w}%.`,
      zh: `含企业作者的论文比例：日本为${jp.share}%，在${sorted.length}个国家中排第${i + 1}（第1名：${top}）。全球为${w}%。`,
      ko: `기업 저자 포함 논문 비율: 일본 ${jp.share}%로 ${sorted.length}개국 중 ${i + 1}위(1위 ${top}). 세계 전체 ${w}%.`,
      es: `Artículos con autor de empresa: Japón ${jp.share}%, puesto ${i + 1} de ${sorted.length} (n.º 1: ${top}). Mundo: ${w}%.`,
    }[lang]);
  }
  return h;
}
