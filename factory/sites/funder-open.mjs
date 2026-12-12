// サイト：税金などで行われた研究は、無料で読めるか（資金提供機関別のオープンアクセス率、OpenAlex）
// 注意：OpenAlex は絞り込みを重ねすぎると黙って無視する。ここでは「4条件以内の絞り込み＋group_by」で数え、割合は割り算で出す。
import { oaGroupAll, oaShort, round, log } from '../lib.mjs';

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });
const MIN_PAPERS = 3000;   // 順位に入れる最低の論文数（少ないと割合が大きく動く）
const MIN_COUNTRY = 5000;  // 資金提供機関の国別に入れる最低の論文数

// 日本の資金提供機関（行を強調表示するため。OpenAlex の表示名の前方一致）
const JP_FUNDERS = [/^Japan /, /^Ministry of (Education|Health|Economy|Agriculture|the Environment|Internal Affairs).*Japan/i, /^Ministry of Education, Culture, Sports, Science/, /^New Energy and Industrial Technology/, /^RIKEN/i, /^Moonshot/, /^Core Research for Evolutional/, /^Strategic Innovation Promotion/, /^Cross-ministerial/, /Japan$/];
const isJP = name => JP_FUNDERS.some(re => re.test(name || ''));

export const meta = {
  id: 'funder-open',
  order: 50,
  dataVersion: 1,
  title: L('税金で行われた研究、無料で読める？', 'Publicly Funded Research: Can You Read It for Free?', '公共资助的研究，能免费阅读吗？', '세금으로 한 연구, 무료로 읽을 수 있을까?', 'Investigación con fondos públicos: ¿se puede leer gratis?'),
  tagline: L(
    '研究費を出した機関ごとに、その成果の論文が誰でも無料で読める（オープンアクセス）割合を並べる。',
    'For each organization that funds research, the share of the resulting papers that anyone can read for free (open access).',
    '按出资机构统计，其资助产出的论文中任何人都能免费阅读（开放获取）的比例。',
    '연구비를 낸 기관별로, 그 성과 논문을 누구나 무료로 읽을 수 있는(오픈 액세스) 비율을 줄 세웠습니다.',
    'Para cada organización que financia investigación, la proporción de los artículos resultantes que cualquiera puede leer gratis (acceso abierto).'),
  sources: [
    { name: 'OpenAlex (CC0)', url: 'https://openalex.org/' },
    { name: 'Unpaywall（OpenAlex の無料公開判定 / open-access status via OpenAlex）', url: 'https://unpaywall.org/' },
  ],
  method: L(
    'OpenAlex で、主要な学術誌（is_core）に載った論文（type:article）のうち、出版年が対象年のものを数えた。資金提供機関は論文に紐づく謝辞・助成情報から OpenAlex が付けたもの（funders）で、1本の論文に複数の機関が付くことがある（機関ごとの数を足すと論文数より多くなる）。無料で読めるかは OpenAlex の is_oa（出版社サイトや公的なリポジトリなどのどこかで無料で全文を読める）による。助成情報が書かれていない論文は、どの機関にも数えられない。論文が' + MIN_PAPERS + '本未満の機関は順位から除く。分野や論文の種類で割合が大きく違うため、機関どうしの優劣ではなく傾向として見てほしい。',
    'Among articles (OpenAlex type:article) in core journals (is_core) published in the target year, we count papers by funder as tagged by OpenAlex from acknowledgements and grant data (funders). One paper can have several funders, so funder counts add up to more than the number of papers. Open access uses OpenAlex is_oa (the full text is free to read somewhere, such as the publisher site or a public repository). Papers with no funding information are not counted for any funder. Funders with fewer than ' + MIN_PAPERS + ' papers are excluded. Rates differ a lot by field and paper type, so read this as a tendency, not a verdict on any one funder.',
    '统计目标年份发表在主要学术期刊（is_core）上的论文（type:article），按 OpenAlex 根据致谢和资助信息标注的资助机构（funders）分类。一篇论文可有多个资助机构，因此各机构论文数相加会多于论文总数。是否可免费阅读采用 OpenAlex 的 is_oa（在出版商网站或公共知识库等处可免费阅读全文）。没有资助信息的论文不计入任何机构。论文少于' + MIN_PAPERS + '篇的机构不参与排名。不同领域和论文类型的比例差异很大，请视为趋势，而非对某机构的评判。',
    'OpenAlex에서 대상 연도에 출판된 주요 학술지(is_core)의 논문(type:article)을, 사사·연구비 정보로 OpenAlex가 붙인 연구비 지원 기관(funders)별로 셌습니다. 한 논문에 여러 기관이 붙을 수 있어 기관별 수를 더하면 논문 수보다 많아집니다. 무료 열람 여부는 OpenAlex의 is_oa(출판사 사이트나 공공 저장소 등 어딘가에서 전문을 무료로 읽을 수 있음)를 따릅니다. 연구비 정보가 없는 논문은 어느 기관에도 세지 않습니다. 논문이 ' + MIN_PAPERS + '편 미만인 기관은 순위에서 제외합니다. 분야와 논문 유형에 따라 비율이 크게 달라 기관 간 우열이 아닌 경향으로 봐 주세요.',
    'Entre los artículos (OpenAlex type:article) de revistas principales (is_core) publicados en el año objetivo, contamos por financiador según lo etiquetado por OpenAlex a partir de agradecimientos y datos de subvenciones (funders). Un artículo puede tener varios financiadores, así que la suma por financiador supera el número de artículos. El acceso abierto usa is_oa de OpenAlex (el texto completo se puede leer gratis en algún sitio, como la web del editor o un repositorio público). Los artículos sin información de financiación no se cuentan para ningún financiador. Se excluyen los financiadores con menos de ' + MIN_PAPERS + ' artículos. Las tasas varían mucho según el campo y el tipo de artículo: léase como tendencia, no como veredicto sobre un financiador.'),
};

export async function collect() {
  const Y = new Date().getUTCFullYear() - 2;   // 無料公開の判定が落ち着くまで少し待つ
  const BASE = `publication_year:${Y},type:article,primary_location.source.is_core:true`;
  const OA = BASE + ',is_oa:true';
  const grp = async (f, by) => {
    const g = await oaGroupAll(f, by);
    const r = g.map(x => ({ key: oaShort(x.key), name: x.key_display_name, count: x.count }));
    r.capped = !!g.capped; r.minCount = g.minCount || 0;
    return r;
  };
  log('funders'); const fAll = await grp(BASE, 'funders.id'), fOa = await grp(OA, 'funders.id');
  log('funder countries'); const cAll = await grp(BASE, 'funders.country_code'), cOa = await grp(OA, 'funders.country_code');
  // 世界全体の推移（資金提供機関は問わない）
  const YA = Y - 6, BY = `publication_year:${YA}-${Y},type:article,primary_location.source.is_core:true`;
  log('years'); const yAll = await grp(BY, 'publication_year'), yOa = await grp(BY + ',is_oa:true', 'publication_year');
  return { Y, YA, fAll, fOa, cAll, cOa, yAll, yOa };
}

// 全体の数と無料の数をつなぐ。上限で切れていて無料側に出てこないものは、数がわからないので落とす
function join(all, oa, min) {
  const o = Object.fromEntries(oa.map(x => [x.key, x.count]));
  return all.filter(x => x.count >= min && (x.key in o || !oa.capped)).map(x => ({ key: x.key, name: x.name, papers: x.count, oa: o[x.key] || 0, share: round((o[x.key] || 0) / x.count * 100, 1) }));
}

export function build(raw) {
  const tot = raw.yAll.find(x => String(x.key) === String(raw.Y)), totOa = raw.yOa.find(x => String(x.key) === String(raw.Y));
  const world = round((totOa?.count || 0) / (tot?.count || 1) * 100, 1);
  const funders = join(raw.fAll, raw.fOa, MIN_PAPERS).map(r => ({ ...r, url: `https://openalex.org/funders/${r.key}`, ...(isJP(r.name) ? { country: 'JP' } : {}) }));
  const countries = join(raw.cAll, raw.cOa, MIN_COUNTRY).map(r => ({ ...r, country: r.key.toUpperCase() }));
  const years = join(raw.yAll, raw.yOa, 1).map(r => ({ ...r, year: String(r.key) }));

  const cN = { key: 'papers', type: 'num', noOutlier: true, label: L(`論文数（${raw.Y}年）`, `Papers (${raw.Y})`, `论文数（${raw.Y}年）`, `논문 수(${raw.Y}년)`, `Artículos (${raw.Y})`) };
  const cO = { key: 'oa', type: 'num', noOutlier: true, label: L('無料で読める数', 'Free to read', '可免费阅读数', '무료 열람 수', 'De lectura gratuita') };
  const cS = { key: 'share', type: 'pct', bar: true, label: L('無料で読める割合', 'Share free to read', '可免费阅读比例', '무료 열람 비율', 'Proporción gratuita') };
  const avg = L(`同じ条件の全論文では ${world}% が無料で読める。`, `Across all papers on the same terms, ${world}% are free to read.`, `同条件下全部论文中，${world}% 可免费阅读。`, `같은 조건의 전체 논문 중 ${world}%를 무료로 읽을 수 있습니다.`, `En todos los artículos con las mismas condiciones, el ${world}% se puede leer gratis.`);
  const d = (a, b) => Object.fromEntries(Object.keys(a).map(k => [k, a[k] + ' ' + b[k]]));
  const cFund = { key: 'name', type: 'text', link: 'url', label: L('資金提供機関', 'Funder', '资助机构', '연구비 지원 기관', 'Financiador') };
  return {
    period: L(`${raw.Y}年に出版された主要誌の論文`, `Core-journal articles published in ${raw.Y}`, `${raw.Y}年出版的主要期刊论文`, `${raw.Y}년 출판된 주요 학술지 논문`, `Artículos de revistas principales publicados en ${raw.Y}`),
    stats: { world, papers: tot?.count || 0, oaPapers: totOa?.count || 0, funders: funders.length },
    views: [
      { id: 'closed', title: L('無料で読める割合が低い資金提供機関', 'Funders with the lowest free-to-read share', '可免费阅读比例低的资助机构', '무료 열람 비율이 낮은 연구비 지원 기관', 'Financiadores con menor proporción gratuita'),
        desc: d(L(`論文が${MIN_PAPERS}本以上ある機関を、無料で読める割合の低い順に。`, `Funders with ${MIN_PAPERS}+ papers, lowest free-to-read share first.`, `论文${MIN_PAPERS}篇以上的机构，按可免费阅读比例由低到高。`, `논문 ${MIN_PAPERS}편 이상 기관을 무료 열람 비율이 낮은 순으로.`, `Financiadores con ${MIN_PAPERS}+ artículos, de menor a mayor proporción gratuita.`), avg),
        columns: [cFund, cS, cO, cN], rows: funders.map(r => ({ ...r })), sort: { key: 'share', dir: 1 }, highlight: 'JP' },
      { id: 'open', title: L('無料で読める割合が高い資金提供機関', 'Funders with the highest free-to-read share', '可免费阅读比例高的资助机构', '무료 열람 비율이 높은 연구비 지원 기관', 'Financiadores con mayor proporción gratuita'),
        desc: d(L(`論文が${MIN_PAPERS}本以上ある機関を、無料で読める割合の高い順に。`, `Funders with ${MIN_PAPERS}+ papers, highest free-to-read share first.`, `论文${MIN_PAPERS}篇以上的机构，按可免费阅读比例由高到低。`, `논문 ${MIN_PAPERS}편 이상 기관을 무료 열람 비율이 높은 순으로.`, `Financiadores con ${MIN_PAPERS}+ artículos, de mayor a menor proporción gratuita.`), avg),
        columns: [cFund, cS, cO, cN], rows: funders.map(r => ({ ...r })), sort: { key: 'share', dir: -1 }, highlight: 'JP' },
      { id: 'countries', title: L('資金提供機関の国別', 'By the funder’s country', '按资助机构所在国家', '연구비 지원 기관의 나라별', 'Por país del financiador'),
        desc: d(L('その国の機関が研究費を出した論文のうち、無料で読める割合。', 'Among papers funded by organizations based in each country, the share that is free to read.', '该国机构资助的论文中可免费阅读的比例。', '해당 나라 기관이 연구비를 낸 논문 중 무료로 읽을 수 있는 비율.', 'De los artículos financiados por organizaciones de cada país, la proporción de lectura gratuita.'), avg),
        columns: [{ key: 'country', type: 'country', label: L('国・地域', 'Country', '国家/地区', '국가·지역', 'País') }, cS, cO, cN], rows: countries, sort: { key: 'share', dir: -1 }, highlight: 'JP' },
      { id: 'years', title: L('世界全体の推移', 'Worldwide trend', '全球趋势', '세계 전체 추이', 'Tendencia mundial'),
        desc: L('主要誌の論文のうち、無料で読める割合の年ごとの変化（資金提供機関は問わない）。新しい年は、あとから無料公開されて数字が上がることがある。', 'Share of core-journal papers that are free to read, by year (any funder or none). Recent years can still rise as papers are made free later.', '主要期刊论文中可免费阅读比例的逐年变化（不区分资助机构）。较新年份的数字可能因日后开放而上升。', '주요 학술지 논문 중 무료로 읽을 수 있는 비율의 연도별 변화(기관 무관). 최근 연도는 나중에 무료 공개되며 오를 수 있습니다.', 'Proporción de artículos de revistas principales de lectura gratuita, por año (con o sin financiador). Los años recientes aún pueden subir.'),
        columns: [{ key: 'year', type: 'text', label: L('出版年', 'Year', '出版年', '출판 연도', 'Año') }, cS, cO, cN], rows: years, minRows: 4, sort: { key: 'year', dir: 1 } },
    ],
  };
}

export function selfCheck(out, add) {
  const s = out.stats;
  if (!(s.papers > 500000)) add('error', `対象の論文が ${s.papers} 本しかない。絞り込みの不具合を疑う`);
  if (!(s.world > 25 && s.world < 90)) add('error', `全体の無料で読める割合 ${s.world}% はありえない値`);
  const f = out.views.find(v => v.id === 'closed').rows;
  if (f.length < 30) add('error', `資金提供機関の行が ${f.length} 行しかない`);
  const bad = f.filter(r => r.oa > r.papers);
  if (bad.length) add('error', `無料の数が論文数を超える機関がある（${bad[0].name}）。数え方の食い違い`);
  const top = [...f].sort((a, b) => b.papers - a.papers)[0];
  if (top && top.papers > s.papers) add('error', `最大の機関の論文数 ${top.papers} が全体 ${s.papers} を超えている`);
  const jp = f.find(r => r.country === 'JP');
  if (!jp) add('warn', '日本の資金提供機関が1つも順位に入っていない（名前の照合を確認）');
}

export function headlines(out, names) {
  const v = Object.fromEntries(out.views.map(x => [x.id, x]));
  const lo = [...v.closed.rows].sort((a, b) => a.share - b.share);
  const hi = [...v.closed.rows].sort((a, b) => b.share - a.share);
  const big = [...v.closed.rows].sort((a, b) => b.papers - a.papers).slice(0, 10).sort((a, b) => a.share - b.share);
  const jp = lo.find(r => r.country === 'JP' && /Japan Society/.test(r.name)) || lo.find(r => r.country === 'JP');
  const w = out.stats.world;
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  if (lo[0] && hi[0]) {
    h.ja.push(`研究費を出した機関ごとに見ると、無料で読める論文の割合は最も低い「${lo[0].name}」で${lo[0].share}%、最も高い「${hi[0].name}」で${hi[0].share}%（全体は${w}%）。`);
    h.en.push(`By funder, the share of papers free to read ranges from ${lo[0].share}% (${lo[0].name}) to ${hi[0].share}% (${hi[0].name}); overall ${w}%.`);
    h.zh.push(`按资助机构看，可免费阅读的论文比例最低为${lo[0].share}%（${lo[0].name}），最高为${hi[0].share}%（${hi[0].name}）；整体${w}%。`);
    h.ko.push(`연구비 지원 기관별로 무료 열람 비율은 ${lo[0].share}%(${lo[0].name})에서 ${hi[0].share}%(${hi[0].name})까지, 전체는 ${w}%.`);
    h.es.push(`Por financiador, la proporción de lectura gratuita va del ${lo[0].share}% (${lo[0].name}) al ${hi[0].share}% (${hi[0].name}); en conjunto, ${w}%.`);
  }
  if (big[0]) {
    h.ja.push(`論文数が多い上位10機関の中で、無料で読める割合がいちばん低いのは「${big[0].name}」の${big[0].share}%。`);
    h.en.push(`Among the 10 funders with the most papers, the lowest free-to-read share is ${big[0].name}: ${big[0].share}%.`);
    h.zh.push(`在论文数最多的10个机构中，可免费阅读比例最低的是“${big[0].name}”，为${big[0].share}%。`);
    h.ko.push(`논문 수 상위 10개 기관 중 무료 열람 비율이 가장 낮은 곳은 ‘${big[0].name}’으로 ${big[0].share}%.`);
    h.es.push(`Entre los 10 financiadores con más artículos, la menor proporción gratuita es la de ${big[0].name}: ${big[0].share}%.`);
  }
  if (jp) {
    const rank = hi.findIndex(r => r.key === jp.key) + 1;
    h.ja.push(`日本の「${jp.name}」の成果論文は${jp.share}%が無料で読める（${hi.length}機関中${rank}位）。`);
    h.en.push(`${jp.share}% of papers funded by ${jp.name} (Japan) are free to read — rank ${rank} of ${hi.length} funders.`);
    h.zh.push(`日本“${jp.name}”资助的论文中${jp.share}%可免费阅读（${hi.length}个机构中第${rank}）。`);
    h.ko.push(`일본 ‘${jp.name}’의 성과 논문은 ${jp.share}%를 무료로 읽을 수 있습니다(${hi.length}개 기관 중 ${rank}위).`);
    h.es.push(`El ${jp.share}% de los artículos financiados por ${jp.name} (Japón) se puede leer gratis: puesto ${rank} de ${hi.length}.`);
  }
  return h;
}

// 手元テスト用の模擬データ
export async function mock() {
  const r = (a, b) => Math.floor(a + Math.random() * (b - a));
  const names = ['National Natural Science Foundation of China', 'National Institutes of Health', 'National Science Foundation', 'European Commission', 'Japan Society for the Promotion of Science', 'Japan Science and Technology Agency', 'Deutsche Forschungsgemeinschaft', 'National Research Foundation of Korea', 'Wellcome Trust', 'Fundamental Research Funds for the Central Universities'];
  for (let i = 0; i < 60; i++) names.push('Funder ' + i);
  const fAll = [], fOa = [];
  names.forEach((n, i) => { const c = r(3000, 400000) / (1 + i / 5), o = Math.floor(c * (0.3 + Math.random() * 0.6)); fAll.push({ key: 'F' + i, name: n, count: Math.floor(c) }); fOa.push({ key: 'F' + i, name: n, count: o }); });
  fAll.capped = fOa.capped = false;
  const cc = ['cn', 'us', 'jp', 'de', 'gb', 'kr', 'br', 'fr', 'it', 'au'];
  const cAll = cc.map((k, i) => ({ key: k, name: k, count: r(20000, 500000) / (1 + i / 3) | 0 })), cOa = cAll.map(x => ({ ...x, count: x.count * 0.55 | 0 }));
  cAll.capped = cOa.capped = false;
  const Y = new Date().getUTCFullYear() - 2, yAll = [], yOa = [];
  for (let y = Y - 6; y <= Y; y++) { const n = 2500000 + (y - Y) * 40000; yAll.push({ key: String(y), name: String(y), count: n }); yOa.push({ key: String(y), name: String(y), count: n * (0.5 + (y - Y + 6) * 0.01) | 0 }); }
  yAll.capped = yOa.capped = false;
  return { Y, YA: Y - 6, fAll, fOa, cAll, cOa, yAll, yOa };
}
