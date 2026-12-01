// サイト：撤回された論文の多い国・出版社・分野（OpenAlex の is_retracted）
// 注意：OpenAlex は is_core と他の絞り込みを重ねすぎると黙って無視する（全件が返る）。
//       そのため件数はすべて「4条件以内の絞り込み＋group_by」で取り、撤回数÷総数で割合を出す。
import { oaGroupAll, oaShort, round, log, fieldI18n } from '../lib.mjs';

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });
const MIN_PAPERS = 20000;   // 順位に入れる最低の論文数（少ないと1件で率が大きく動く）

export const meta = {
  id: 'retractions',
  order: 40,
  dataVersion: 2,
  title: L('撤回された論文の多い国・出版社・分野', 'Where Retracted Papers Come From', '被撤回论文多的国家、出版商与领域', '철회된 논문이 많은 나라·출판사·분야', 'De dónde salen los artículos retractados'),
  tagline: L(
    '主要な学術誌に載ったのに、あとから撤回された論文。1万本あたり何本かを、国・出版社・分野・年ごとに並べる。',
    'Papers published in major journals and later retracted — how many per 10,000, by country, publisher, field and year.',
    '刊登在主要学术期刊后又被撤回的论文——按国家、出版商、领域和年份，统计每1万篇中有几篇。',
    '주요 학술지에 실렸다가 나중에 철회된 논문. 1만 편당 몇 편인지 나라·출판사·분야·연도별로 줄 세웠습니다.',
    'Artículos publicados en revistas principales y luego retractados: cuántos por cada 10.000, por país, editorial, campo y año.'),
  sources: [
    { name: 'OpenAlex (CC0)', url: 'https://openalex.org/' },
    { name: 'Retraction Watch Database（OpenAlex 経由 / via OpenAlex）', url: 'https://retractionwatch.com/retraction-watch-database-user-guide/' },
  ],
  method: L(
    '主要な学術誌（OpenAlex の is_core）に載った論文（type:article）のうち、撤回済みの印（is_retracted、Retraction Watch のデータなど）が付いたものを数え、同じ条件の論文の総数で割って1万本あたりにした。撤回には何年もかかることが多いので、出版から4年以上たった8年分の論文を対象にする（新しい年の数字はこれから増える可能性がある）。国は著者の所属国で、共著は各国に1本ずつ数える。出版社は雑誌を直接出している会社で、親会社にはまとめない（たとえば Hindawi は Wiley の子会社だが別に数える）。論文が2万本未満の国・出版社は順位から除く。撤回の理由（不正・誤り・出版社側の問題など）は区別していない。',
    'We count articles (OpenAlex type:article) in core journals (is_core) flagged as retracted (is_retracted, based on sources such as the Retraction Watch Database) and divide by the total number of such articles, per 10,000. Retractions often take years, so we use eight publication years ending four years ago (figures for recent years may still rise). Countries are author countries, full counting. Publishers are the companies that directly publish the journal, not their parents (e.g. Hindawi is counted separately from its parent Wiley). Countries and publishers with fewer than 20,000 papers are excluded. Reasons for retraction (misconduct, honest error, publisher problems) are not distinguished.',
    '统计主要学术期刊（is_core）上的论文（type:article）中带有撤回标记（is_retracted，来源包括 Retraction Watch 数据库）的数量，除以同条件论文总数，换算为每1万篇。撤回往往需要数年，因此对象为截至四年前的八个出版年（较新年份的数字今后可能上升）。国家按作者所属国，合著论文对每个国家各计1篇。出版商为直接出版期刊的公司，不并入母公司（例如 Hindawi 与其母公司 Wiley 分开计算）。论文少于2万篇的国家和出版商不参与排名。不区分撤回原因（不端行为、诚实错误、出版方问题等）。',
    '주요 학술지(is_core)에 실린 논문(type:article) 중 철회 표시(is_retracted, Retraction Watch 데이터베이스 등)가 붙은 것을 세어 같은 조건의 전체 논문 수로 나눠 1만 편당으로 냈습니다. 철회에는 수년이 걸리는 경우가 많아 출판 후 4년 이상 지난 8개 연도를 대상으로 합니다(최근 연도의 수치는 앞으로 늘 수 있음). 나라는 저자 소속국이며 공저는 나라마다 1편씩 셉니다. 출판사는 학술지를 직접 내는 회사로 모회사에 합치지 않습니다(예: Hindawi는 모회사 Wiley와 따로 셈). 논문 2만 편 미만인 나라·출판사는 순위에서 제외합니다. 철회 사유(부정·오류·출판사 문제 등)는 구분하지 않습니다.',
    'Contamos los artículos (OpenAlex type:article) de revistas principales (is_core) marcados como retractados (is_retracted, con fuentes como la base de datos de Retraction Watch) y los dividimos por el total de artículos con las mismas condiciones, por cada 10.000. Las retractaciones suelen tardar años, así que usamos ocho años de publicación que terminan hace cuatro (las cifras de los años recientes aún pueden subir). Los países son los de los autores, con recuento completo. Las editoriales son las que publican directamente la revista, sin agrupar en la matriz (p. ej., Hindawi se cuenta aparte de su matriz Wiley). Se excluyen países y editoriales con menos de 20.000 artículos. No se distinguen los motivos de retractación (fraude, error honesto, problemas de la editorial).'),
};

export async function collect() {
  const Y2 = new Date().getUTCFullYear() - 4, Y1 = Y2 - 7;
  const BASE = `publication_year:${Y1}-${Y2},type:article,primary_location.source.is_core:true`;
  const RET = BASE + ',is_retracted:true';
  const grp = async (f, by, max) => (await oaGroupAll(f, by, max ? { max } : {})).map(g => ({ key: oaShort(g.key), name: g.key_display_name, count: g.count }));
  log('countries'); const cAll = await grp(BASE, 'authorships.countries'), cRet = await grp(RET, 'authorships.countries');
  // 注意：ページ送りの group_by は件数順ではなくキー順に返るので、上限を付けずに全部取る
  log('publishers'); const pAll = await grp(BASE, 'primary_location.source.host_organization'), pRet = await grp(RET, 'primary_location.source.host_organization');
  log('fields'); const fAll = await grp(BASE, 'primary_topic.field.id'), fRet = await grp(RET, 'primary_topic.field.id');
  log('years'); const yAll = await grp(BASE, 'publication_year'), yRet = await grp(RET, 'publication_year');
  return { Y1, Y2, cAll, cRet, pAll, pRet, fAll, fRet, yAll, yRet };
}

function join(all, ret, min) {
  const r = Object.fromEntries(ret.map(x => [x.key, x.count]));
  return all.filter(x => x.count >= min).map(x => ({ key: x.key, name: x.name, papers: x.count, retracted: r[x.key] || 0, per10k: round((r[x.key] || 0) / x.count * 1e4, 1) }));
}

export function build(raw) {
  const totAll = raw.yAll.reduce((s, x) => s + x.count, 0), totRet = raw.yRet.reduce((s, x) => s + x.count, 0);
  const world = round(totRet / (totAll || 1) * 1e4, 1);
  const countries = join(raw.cAll, raw.cRet, MIN_PAPERS).map(r => ({ ...r, country: r.key }));
  const publishers = join(raw.pAll, raw.pRet, MIN_PAPERS).map(r => ({ ...r, url: `https://openalex.org/publishers/${r.key}` }));
  const fields = join(raw.fAll, raw.fRet, 1000).map(r => ({ ...r, field: fieldI18n(r.name) }));
  const years = join(raw.yAll, raw.yRet, 1).map(r => ({ ...r, year: String(r.key) }));
  const cN = { key: 'papers', type: 'num', noOutlier: true, label: L(`論文数（${raw.Y1}〜${raw.Y2}年）`, `Papers (${raw.Y1}–${raw.Y2})`, `论文数（${raw.Y1}–${raw.Y2}年）`, `논문 수(${raw.Y1}~${raw.Y2}년)`, `Artículos (${raw.Y1}–${raw.Y2})`) };
  const cR = { key: 'retracted', type: 'num', noOutlier: true, label: L('撤回された数', 'Retracted', '被撤回数', '철회 수', 'Retractados') };
  const cP = { key: 'per10k', type: 'num', digits: 1, bar: true, label: L('1万本あたり', 'Per 10,000', '每1万篇', '1만 편당', 'Por 10.000') };
  const avg = L(`全体では1万本あたり${world}本。`, `Overall: ${world} per 10,000.`, `整体为每1万篇 ${world} 篇。`, `전체로는 1만 편당 ${world}편.`, `En conjunto: ${world} por cada 10.000.`);
  const d = (a, b) => Object.fromEntries(Object.keys(a).map(k => [k, a[k] + ' ' + b[k]]));
  return {
    period: L(`${raw.Y1}〜${raw.Y2}年に出版された主要誌の論文`, `Core-journal articles published ${raw.Y1}–${raw.Y2}`, `${raw.Y1}–${raw.Y2}年出版的主要期刊论文`, `${raw.Y1}~${raw.Y2}년 출판된 주요 학술지 논문`, `Artículos de revistas principales publicados en ${raw.Y1}–${raw.Y2}`),
    stats: { world, totAll, totRet },
    views: [
      { id: 'countries', title: L('撤回の多い国', 'Countries by retraction rate', '撤回率高的国家', '철회율이 높은 나라', 'Países por tasa de retractación'),
        desc: d(L('論文1万本あたりの撤回数（著者の所属国）。', 'Retractions per 10,000 papers, by author country.', '按作者所属国家统计的每1万篇撤回数。', '저자 소속국별 논문 1만 편당 철회 수.', 'Retractaciones por cada 10.000 artículos, por país del autor.'), avg),
        columns: [{ key: 'country', type: 'country', label: L('国・地域', 'Country', '国家/地区', '국가·지역', 'País') }, cP, cR, cN], rows: countries, sort: { key: 'per10k', dir: -1 }, highlight: 'JP' },
      { id: 'publishers', title: L('撤回の多い出版社', 'Publishers by retraction rate', '撤回率高的出版商', '철회율이 높은 출판사', 'Editoriales por tasa de retractación'),
        desc: d(L('雑誌を直接出している出版社ごとの、論文1万本あたりの撤回数。', 'Retractions per 10,000 papers, by the company that directly publishes the journal.', '按直接出版期刊的出版商统计的每1万篇撤回数。', '학술지를 직접 내는 출판사별 논문 1만 편당 철회 수.', 'Retractaciones por cada 10.000 artículos, por la editorial que publica directamente la revista.'), avg),
        columns: [{ key: 'name', type: 'text', link: 'url', label: L('出版社', 'Publisher', '出版商', '출판사', 'Editorial') }, cP, cR, cN], rows: publishers, sort: { key: 'per10k', dir: -1 } },
      { id: 'fields', title: L('撤回の多い分野', 'Fields by retraction rate', '撤回率高的领域', '철회율이 높은 분야', 'Campos por tasa de retractación'),
        desc: d(L('26分野ごとの、論文1万本あたりの撤回数。', 'Retractions per 10,000 papers in each of 26 fields.', '26个领域各自的每1万篇撤回数。', '26개 분야별 논문 1만 편당 철회 수.', 'Retractaciones por cada 10.000 artículos en cada uno de los 26 campos.'), avg),
        columns: [{ key: 'field', type: 'i18n', label: L('分野', 'Field', '领域', '분야', 'Campo') }, cP, cR, cN], rows: fields, minRows: 5, sort: { key: 'per10k', dir: -1 } },
      { id: 'years', title: L('出版年ごとの撤回', 'Retractions by publication year', '按出版年统计的撤回', '출판 연도별 철회', 'Retractaciones por año de publicación'),
        desc: L('出版された年ごとの、論文1万本あたりの撤回数。特定の出版社による大量撤回があると、その年が突出する。撤回は出版から何年もあとに起きることがあるので、新しい年の数字はこれから増える可能性がある。', 'Retractions per 10,000 papers by year of publication. Mass retractions by a single publisher can make one year stand out. Retractions can come years after publication, so figures for recent years may still rise.', '按出版年份统计的每1万篇撤回数。若某出版商大规模撤稿，该年份会格外突出。撤回可能在出版多年后才发生，因此较新年份的数字今后可能上升。', '출판 연도별 논문 1만 편당 철회 수. 특정 출판사의 대량 철회가 있으면 그 해가 두드러집니다. 철회는 출판 몇 년 뒤에 일어나기도 해서 최근 연도의 수치는 앞으로 늘 수 있습니다.', 'Retractaciones por cada 10.000 artículos según el año de publicación. Las retractaciones masivas de una sola editorial pueden hacer destacar un año. Pueden llegar años después de la publicación, así que las cifras de los años recientes aún pueden subir.'),
        columns: [{ key: 'year', type: 'text', label: L('出版年', 'Year', '出版年', '출판 연도', 'Año') }, cP, cR, cN], rows: years, minRows: 5, sort: { key: 'per10k', dir: -1 } },
    ],
  };
}

export function selfCheck(out, add) {
  const w = out.stats.world;
  if (!(w > 3 && w < 100)) add('error', `全体の撤回率が1万本あたり ${w} 本。集計の誤りを疑う`);
  const pub = out.views.find(v => v.id === 'publishers').rows;
  const sumRet = pub.reduce((s, r) => s + r.retracted, 0);
  if (sumRet > out.stats.totRet * 1.02) add('error', `出版社ごとの撤回数の合計（${sumRet}）が全体（${out.stats.totRet}）を超えている。親子会社の二重計上を疑う`);
  const jp = out.views.find(v => v.id === 'countries').rows.find(r => r.country === 'JP');
  if (!jp || jp.papers < 300000) add('error', `日本の論文数 ${jp?.papers} が少なすぎる`);
}

export function headlines(out, names) {
  const v = Object.fromEntries(out.views.map(x => [x.id, x]));
  const srt = rows => [...rows].sort((a, b) => b.per10k - a.per10k);
  const c = srt(v.countries.rows), p = srt(v.publishers.rows), f = srt(v.fields.rows);
  const ji = c.findIndex(r => r.country === 'JP'), jp = c[ji];
  const w = out.stats.world;
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  for (const l of Object.keys(h)) {
    const top = names(c[0].country, l);
    h[l].push({
      ja: `撤回がいちばん多い国は${top}で、論文1万本あたり${c[0].per10k}本（全体は${w}本）。`,
      en: `Highest retraction rate: ${top}, ${c[0].per10k} per 10,000 papers (overall ${w}).`,
      zh: `撤回率最高的国家是${top}，每1万篇 ${c[0].per10k} 篇（整体 ${w} 篇）。`,
      ko: `철회율이 가장 높은 나라는 ${top}, 논문 1만 편당 ${c[0].per10k}편(전체 ${w}편).`,
      es: `Mayor tasa de retractación: ${top}, ${c[0].per10k} por cada 10.000 artículos (en conjunto, ${w}).`,
    }[l]);
    if (jp) h[l].push({
      ja: `日本は${c.length}か国中${ji + 1}位、1万本あたり${jp.per10k}本。`,
      en: `Japan ranks ${ji + 1} of ${c.length}, at ${jp.per10k} per 10,000.`,
      zh: `日本在${c.length}个国家中排第${ji + 1}，每1万篇 ${jp.per10k} 篇。`,
      ko: `일본은 ${c.length}개국 중 ${ji + 1}위, 1만 편당 ${jp.per10k}편.`,
      es: `Japón ocupa el puesto ${ji + 1} de ${c.length}, con ${jp.per10k} por cada 10.000.`,
    }[l]);
    if (p[0]) h[l].push({
      ja: `出版社では「${p[0].name}」が1万本あたり${p[0].per10k}本でいちばん多い。`,
      en: `Among publishers, ${p[0].name} has the most: ${p[0].per10k} per 10,000.`,
      zh: `出版商中“${p[0].name}”最多，每1万篇 ${p[0].per10k} 篇。`,
      ko: `출판사 중에서는 ‘${p[0].name}’가 1만 편당 ${p[0].per10k}편으로 가장 많다.`,
      es: `Entre las editoriales, ${p[0].name} es la que más tiene: ${p[0].per10k} por cada 10.000.`,
    }[l]);
  }
  return h;
}
