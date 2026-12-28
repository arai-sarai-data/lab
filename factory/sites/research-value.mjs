// サイト：研究のコスパ 世界ランキング（OpenAlex × 世界銀行）
import { oaGroupAll, worldBank, round, log } from '../lib.mjs';

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });

export const meta = {
  id: 'research-value',
  order: 20,
  dataVersion: 4,
  title: L('研究のコスパ 世界ランキング', 'Research Bang for the Buck: World Ranking', '科研性价比 世界排名', '연구 가성비 세계 순위', 'Rendimiento de la investigación: ranking mundial'),
  tagline: L(
    '研究費1ドルあたり、研究者1人あたり、人口あたりで、どの国がいちばん論文を出し、よく引用され、無料で公開しているか。',
    'Which countries publish the most per research dollar, per researcher and per person — and how much of it is highly cited and free to read?',
    '按每美元研发经费、每位研究人员、每人口计算，哪个国家发表论文最多、被引最多、开放获取最多？',
    '연구비 1달러당, 연구자 1명당, 인구당 어느 나라가 논문을 가장 많이 내고, 많이 인용되고, 무료로 공개할까?',
    '¿Qué países publican más por dólar invertido en I+D, por investigador y por habitante, y cuánto de ello es muy citado y de libre acceso?'),
  sources: [
    { name: 'OpenAlex (CC0)', url: 'https://openalex.org/' },
    { name: 'World Bank Open Data (CC BY 4.0)', url: 'https://data.worldbank.org/' },
  ],
  method: L(
    '論文数は OpenAlex で主要な学術誌（is_core）に載った論文（type:article）を著者の所属国ごとに数えた（共著は各国に1本ずつ数える方式）。研究費は世界銀行の「研究開発費の対GDP比」×「GDP（米ドル）」、研究者数は「人口100万人あたり研究者数」×人口で、各国で最新の年の値を使う。よく引用される論文の割合は、論文の分野と年をそろえた被引用数で上位10%に入る論文の割合（引用が集まるまで時間がかかるため3年前の論文で数える）。論文2,000本未満の国は除く。比率がゆがまないよう、研究費あたりは研究費が年10億ドル以上、研究者あたりは研究者が5,000人以上で、どちらも統計が論文の年から4年以内の国だけを順位に入れる。',
    'Articles (OpenAlex type:article) in core journals (is_core) are counted by author country (full counting: a co-authored paper counts once for each country). R&D spending = World Bank “R&D expenditure (% of GDP)” × GDP (current US$); researchers = “researchers per million people” × population, latest available year per country. Highly cited share = share of papers in the top 10% by field- and year-normalised citations, measured on papers from three years earlier so citations can accumulate. Countries with fewer than 2,000 papers are excluded. To avoid distorted ratios, per-dollar rankings include only countries spending at least US$1bn a year on R&D, and per-researcher rankings only those with at least 5,000 researchers, in both cases with statistics no more than four years older than the paper year.',
    '论文数按 OpenAlex 中主要期刊（is_core）上的论文（type:article）以作者所属国家统计（合著论文对每个国家各计1篇）。研发经费＝世界银行“研发支出占GDP比例”×GDP（现价美元）；研究人员＝“每百万人研究人员数”×人口，取各国最新年份。高被引比例＝按领域和年份标准化的被引次数位于前10%的论文比例（为积累引用，使用三年前的论文）。论文少于2,000篇的国家不计入。为避免比例失真，按经费排名仅含年研发经费10亿美元以上的国家，按研究人员排名仅含研究人员5,000人以上的国家，且统计年份距论文年份均不超过4年。',
    '논문 수는 OpenAlex에서 주요 학술지(is_core)에 실린 논문(type:article)을 저자 소속 국가별로 셌습니다(공저 논문은 각 나라에 1편씩). 연구비 = 세계은행 “연구개발비 GDP 대비 비율” × GDP(미 달러), 연구자 수 = “인구 100만 명당 연구자 수” × 인구, 나라별 최신 연도 값. 고인용 비율은 분야·연도를 맞춘 피인용 상위 10% 논문의 비율(인용이 쌓이도록 3년 전 논문 기준). 논문 2,000편 미만 국가는 제외. 비율 왜곡을 막기 위해 연구비당 순위는 연구비 연 10억 달러 이상, 연구자당 순위는 연구자 5,000명 이상이며 통계가 논문 연도로부터 4년 이내인 나라만 넣습니다.',
    'Los artículos (OpenAlex type:article) de revistas principales (is_core) se cuentan por país del autor (recuento completo: un artículo en coautoría cuenta una vez por país). Gasto en I+D = «Gasto en I+D (% del PIB)» del Banco Mundial × PIB (US$ corrientes); investigadores = «investigadores por millón de habitantes» × población, último año disponible. Cuota muy citada = proporción de artículos en el 10% superior por citas normalizadas por campo y año, medida en artículos de hace tres años. Se excluyen los países con menos de 2.000 artículos. Para evitar ratios distorsionados, la clasificación por dólar solo incluye países que gastan al menos 1.000 M US$ al año en I+D, y la de investigadores solo los que tienen al menos 5.000, en ambos casos con estadísticas como máximo cuatro años anteriores al año de los artículos.'),
};

export async function collect() {
  const Y = new Date().getUTCFullYear() - 2;  // 論文数は登録がほぼ終わった年
  const YC = Y - 1;                           // 被引用は少し古い年（3年前）
  const g = async f => Object.fromEntries((await oaGroupAll(f, 'authorships.countries')).map(x => [x.key.split('/').pop(), x.count]));
  const T = ',type:article,primary_location.source.is_core:true';  // 主要誌の論文だけに絞る
  log('papers'); const papers = await g(`publication_year:${Y}${T}`);
  log('oa'); const oa = await g(`publication_year:${Y}${T},open_access.is_oa:true`);
  log('cited total'); const citedBase = await g(`publication_year:${YC}${T},citation_normalized_percentile.value:>-1`);
  log('top10'); const top10 = await g(`publication_year:${YC}${T},citation_normalized_percentile.value:>0.9`);
  log('world bank');
  const pop = await worldBank('SP.POP.TOTL');
  const gdp = await worldBank('NY.GDP.MKTP.CD');
  const rd = await worldBank('GB.XPD.RSDV.GD.ZS');
  const res = await worldBank('SP.POP.SCIE.RD.P6');
  return { Y, YC, papers, oa, citedBase, top10, pop, gdp, rd, res };
}

const MIN_PAPERS = 2000;
const MAX_AGE = 4;  // 2026-12-28 5→4：研究者統計が2019年のナイジェリアが「研究者あたり」で極端な1位になっていた

export function build(raw) {
  const rows = [];
  for (const [c, n] of Object.entries(raw.papers)) {
    if (n < MIN_PAPERS) continue;
    const pop = raw.pop[c]?.value, gdp = raw.gdp[c]?.value, rd = raw.rd[c]?.value, res = raw.res[c]?.value;
    // 分母が小さすぎる・古すぎる国は比率の順位から外す（研究費10億ドル以上・研究者5,000人以上、統計が論文の年から4年以内）
    const rdYear = raw.rd[c]?.year, resYear = raw.res[c]?.year;
    let rdUsd = gdp && rd ? gdp * rd / 100 : null;
    if (rdUsd != null && (rdUsd < 1e9 || raw.Y - rdYear > MAX_AGE)) rdUsd = null;
    let researchers = res && pop ? res * pop / 1e6 : null;
    if (researchers != null && (researchers < 5000 || raw.Y - resYear > MAX_AGE)) researchers = null;
    rows.push({
      key: c, country: c, papers: n,
      perMillion: pop ? round(n / pop * 1e6, 0) : null,
      perBillionRD: rdUsd ? round(n / (rdUsd / 1e9), 0) : null,
      per100Researchers: researchers ? round(n / researchers * 100, 1) : null,
      rdPct: rd != null ? round(rd, 2) : null,
      top10: raw.citedBase[c] >= 500 ? round((raw.top10[c] || 0) / raw.citedBase[c] * 100, 1) : null,
      oaRate: round((raw.oa[c] || 0) / n * 100, 1),
      years: { rd: raw.rd[c]?.year ?? null, res: raw.res[c]?.year ?? null },
    });
  }
  // 主要誌の論文全体（全世界）のうち、よく引用される上位10%に入る割合。比べるときの基準にする
  const sumB = Object.values(raw.citedBase).reduce((a, b) => a + b, 0), sumT = Object.values(raw.top10).reduce((a, b) => a + b, 0);
  const avgTop = round(sumT / (sumB || 1) * 100, 1);
  const cC = { key: 'country', type: 'country', label: L('国・地域', 'Country', '国家/地区', '국가·지역', 'País') };
  const cP = { key: 'papers', type: 'num', noOutlier: true, label: L(`論文数（${raw.Y}年）`, `Papers (${raw.Y})`, `论文数（${raw.Y}年）`, `논문 수(${raw.Y}년)`, `Artículos (${raw.Y})`) };
  const cPM = { key: 'perMillion', type: 'num', bar: true, label: L('人口100万人あたり', 'Per million people', '每百万人', '인구 100만 명당', 'Por millón de hab.') };
  const cRD = { key: 'perBillionRD', type: 'num', bar: true, label: L('研究費10億ドルあたり', 'Per US$1bn R&D', '每10亿美元研发经费', '연구비 10억 달러당', 'Por 1.000 M US$ de I+D') };
  const cR = { key: 'per100Researchers', type: 'num', digits: 1, bar: true, label: L('研究者100人あたり', 'Per 100 researchers', '每100名研究人员', '연구자 100명당', 'Por 100 investigadores') };
  const cT = { key: 'top10', type: 'pct', bar: true, label: L(`よく引用される割合（${raw.YC}年）`, `Top-10% cited (${raw.YC})`, `高被引比例（${raw.YC}年）`, `고인용 비율(${raw.YC}년)`, `En el 10% más citado (${raw.YC})`) };
  const cO = { key: 'oaRate', type: 'pct', bar: true, label: L('無料で読める割合', 'Open access', '开放获取比例', '무료 공개 비율', 'Acceso abierto') };
  const cRp = { key: 'rdPct', type: 'pct', digits: 2, label: L('研究費の対GDP比', 'R&D % of GDP', '研发占GDP比', '연구비 GDP 대비', 'I+D % del PIB') };
  const all = [cC, cP, cRD, cR, cPM, cT, cO, cRp];
  const mk = (id, key, title, desc, dir = -1) => ({ id, title, desc, columns: all, rows: rows.filter(r => r[key] != null).map(r => ({ ...r })), sort: { key, dir }, highlight: 'JP' });
  return {
    period: L(`論文は${raw.Y}年、被引用は${raw.YC}年の論文`, `Papers from ${raw.Y}; citations for ${raw.YC} papers`, `论文为${raw.Y}年，被引为${raw.YC}年论文`, `논문은 ${raw.Y}년, 인용은 ${raw.YC}년 논문`, `Artículos de ${raw.Y}; citas de artículos de ${raw.YC}`),
    stats: { countries: rows.length, avgTop, Y: raw.Y, years: { pop: raw.pop.JP?.year ?? null, gdp: raw.gdp.JP?.year ?? null } },
    views: [
      mk('per-rd', 'perBillionRD', L('研究費あたりの論文数', 'Papers per research dollar', '每单位研发经费的论文数', '연구비당 논문 수', 'Artículos por dólar de I+D'), L('研究費10億ドルで何本の論文が出ているか。', 'How many papers each US$1bn of R&D spending produces.', '每10亿美元研发经费产出多少篇论文。', '연구비 10억 달러로 논문이 몇 편 나오는가.', 'Cuántos artículos produce cada 1.000 M US$ de gasto en I+D.')),
      mk('per-researcher', 'per100Researchers', L('研究者1人あたりの論文数', 'Papers per researcher', '人均研究人员论文数', '연구자 1인당 논문 수', 'Artículos por investigador'), L('研究者100人あたりで1年に何本の論文が出ているか。', 'Papers per 100 researchers per year.', '每100名研究人员每年发表的论文数。', '연구자 100명당 1년 논문 수.', 'Artículos al año por cada 100 investigadores.')),
      mk('top10', 'top10', L('よく引用される論文の割合', 'Share of highly cited papers', '高被引论文比例', '고인용 논문 비율', 'Proporción de artículos muy citados'), L(`分野と年をそろえて、引用数が全論文の上位10%に入る論文の割合。主要誌の論文全体では ${avgTop}%。`, `Share of papers in the top 10% of all papers by normalised citations. Across all core-journal papers it is ${avgTop}%.`, `按领域和年份标准化后，被引次数位于全部论文前10%的论文比例。主要期刊论文整体为 ${avgTop}%。`, `분야·연도를 맞춘 피인용 수가 전체 논문 상위 10%에 드는 논문 비율. 주요 학술지 논문 전체로는 ${avgTop}%.`, `Proporción de artículos en el 10% más citado de todos los artículos. En el conjunto de revistas principales es del ${avgTop}%.`)),
      mk('open', 'oaRate', L('無料で読める論文の割合', 'Share of papers free to read', '可免费阅读的论文比例', '무료로 읽을 수 있는 논문 비율', 'Proporción de artículos de libre acceso'), L('誰でも無料で読める形で公開されている論文の割合。', 'Share of papers anyone can read for free.', '任何人都能免费阅读的论文比例。', '누구나 무료로 읽을 수 있는 논문 비율.', 'Proporción de artículos que cualquiera puede leer gratis.')),
      mk('per-capita', 'perMillion', L('人口あたりの論文数', 'Papers per person', '人均论文数', '인구당 논문 수', 'Artículos por habitante'), L('人口100万人あたりの論文数。', 'Papers per million people.', '每百万人的论文数。', '인구 100만 명당 논문 수.', 'Artículos por millón de habitantes.')),
      mk('volume', 'papers', L('論文の数', 'Total papers', '论文总数', '논문 수', 'Total de artículos'), L('著者の所属国ごとの論文数。', 'Papers by author country.', '按作者所属国家统计的论文数。', '저자 소속 국가별 논문 수.', 'Artículos por país del autor.')),
    ],
  };
}

// サイト固有の点検：世界全体のよく引用される割合は定義上ほぼ10%。大きく外れたら絞り込みの不具合を疑う
export function selfCheck(out, add) {
  // 人口・GDP は毎年更新される統計。最新の年が古ければ取得の不具合（2026-11 に全か国が2014年の値になる不具合があった）
  const yrs = out.stats.years || {};
  for (const k of ['pop', 'gdp']) if (!(yrs[k] >= out.stats.Y - 2)) add('error', `${k} の最新年が ${yrs[k]}。世界銀行の取得で古い年を使っている疑い`);
  // 主要誌に絞ると全論文基準の上位10%に入る割合は10%より高くなる（実測で約2割）。ありえない値だけ止める
  const w = out.stats.avgTop;
  if (!(w > 8 && w < 40)) add('error', `主要誌の論文がよく引用される上位10%に入る割合が ${w}%。集計の誤りを疑う`);
  const jp = out.views.find(x => x.id === 'volume').rows.find(r => r.country === 'JP');
  if (!jp || jp.papers < 30000 || jp.papers > 400000) add('error', `日本の論文数 ${jp?.papers} は桁がおかしい`);
}

export function headlines(out, names) {
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  for (const v of out.views.slice(0, 4)) {
    const sorted = [...v.rows].sort((a, b) => (a[v.sort.key] - b[v.sort.key]) * v.sort.dir);
    const i = sorted.findIndex(r => r.country === 'JP');
    if (i < 0) continue;
    for (const lang of Object.keys(h)) {
      const top = names(sorted[0].country, lang);
      const t = v.title[lang];
      const first = i === 0;
      h[lang].push((first ? {
        ja: `${t}：日本が${sorted.length}か国中1位。`,
        en: `${t}: Japan ranks No. 1 of ${sorted.length}.`,
        zh: `${t}：日本在${sorted.length}个国家中排名第1。`,
        ko: `${t}: 일본이 ${sorted.length}개국 중 1위.`,
        es: `${t}: Japón es n.º 1 de ${sorted.length}.`,
      } : {
        ja: `${t}：日本は${sorted.length}か国中${i + 1}位（1位は${top}）。`,
        en: `${t}: Japan ranks ${i + 1} of ${sorted.length} (No. 1: ${top}).`,
        zh: `${t}：日本在${sorted.length}个国家中排第${i + 1}（第1名：${top}）。`,
        ko: `${t}: 일본은 ${sorted.length}개국 중 ${i + 1}위(1위 ${top}).`,
        es: `${t}: Japón ocupa el puesto ${i + 1} de ${sorted.length} (n.º 1: ${top}).`,
      })[lang]);
    }
  }
  return h;
}
