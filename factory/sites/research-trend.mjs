// サイト：いま伸びている研究・消えていく研究（OpenAlex）
import { oaGroupAll, oaListAll, oaShort, ymd, monthsAgo, round, fieldI18n, log } from '../lib.mjs';

export const meta = {
  id: 'research-trend',
  order: 10,
  dataVersion: 3,
  title: {
    ja: 'いま伸びている研究、消えていく研究',
    en: 'Research on the Rise, Research Fading Away',
    zh: '正在崛起的研究，正在消失的研究',
    ko: '뜨는 연구, 지는 연구',
    es: 'Investigación en auge, investigación que se apaga',
  },
  tagline: {
    ja: '世界の論文約4,500テーマを1年ごとに比べ、急に増えた研究と減った研究を毎週洗い出す。日本が乗り遅れているテーマも。',
    en: 'We compare about 4,500 research topics year over year and list, every week, what is surging and what is shrinking — and where Japan is missing out.',
    zh: '每周比较全球约4,500个研究主题的论文数量，找出激增与骤减的研究，以及日本落后的领域。',
    ko: '전 세계 약 4,500개 연구 주제의 논문 수를 1년 단위로 비교해, 급증·급감한 연구와 일본이 뒤처진 주제를 매주 찾아냅니다.',
    es: 'Comparamos cada semana unos 4.500 temas de investigación año contra año: lo que se dispara, lo que se desploma y dónde Japón se queda atrás.',
  },
  sources: [{ name: 'OpenAlex (CC0)', url: 'https://openalex.org/' }],
  method: {
    ja: '論文（OpenAlex の type:article）の主テーマ（OpenAlex primary_topic）ごとに、直近12か月（2か月前まで）と、その前の12か月の論文数を数えて比べた。登録の遅れを避けるため直近2か月は除く。前の期間が300本未満のテーマは伸び率の順位から外す。公開APIの取得件数の上限で数が取れなかったテーマは0ではなく「不明」として順位に入れない。日本の割合は、著者に日本の機関が含まれる論文の割合。',
    en: 'For each article’s (OpenAlex type:article) primary topic (OpenAlex primary_topic) we count papers in the latest 12 months (ending 2 months ago) and in the 12 months before. The last 2 months are excluded to avoid indexing lag. Topics with fewer than 300 papers in the earlier window are excluded from growth rankings. Topics whose counts could not be retrieved within the public API limits are treated as unknown, not zero, and left out. Japan share = share of papers with at least one Japan-based author institution.',
    zh: '按每篇论文（OpenAlex 的 type:article）的主主题（OpenAlex primary_topic），统计最近12个月（截至2个月前）及其前12个月的论文数并比较。为避免收录延迟，排除最近2个月。前一期间少于300篇的主题不参与增长率排名。因公开API取数上限而无法获取的主题视为“未知”而非0，不参与排名。日本占比＝含日本机构作者的论文比例。',
    ko: '각 논문(OpenAlex type:article)의 주 주제(OpenAlex primary_topic)별로 최근 12개월(2개월 전까지)과 그 이전 12개월의 논문 수를 세어 비교했습니다. 등록 지연을 피하려고 최근 2개월은 제외합니다. 이전 기간 300편 미만 주제는 증가율 순위에서 제외합니다. 공개 API 조회 한도로 수를 얻지 못한 주제는 0이 아닌 ‘알 수 없음’으로 보고 순위에서 뺍니다. 일본 비율은 일본 기관 저자가 포함된 논문의 비율입니다.',
    es: 'Para el tema principal de cada artículo (OpenAlex type:article) (OpenAlex primary_topic) contamos los artículos de los últimos 12 meses (hasta hace 2 meses) y de los 12 meses anteriores. Se excluyen los 2 últimos meses por el retraso de indexación. Los temas con menos de 300 artículos en el periodo anterior no entran en las clasificaciones de crecimiento. Los temas cuyo recuento no pudo obtenerse dentro de los límites de la API pública se tratan como desconocidos, no como cero, y se excluyen. Cuota de Japón = proporción de artículos con al menos una institución japonesa.',
  },
};

export async function collect() {
  const now = new Date();
  const w = { aFrom: ymd(monthsAgo(26, now)), aTo: ymd(monthsAgo(14, now)), bFrom: ymd(monthsAgo(14, now)), bTo: ymd(monthsAgo(2, now)) };
  // 期間の境目の重複を避ける：A は bFrom の前日まで
  const aToD = new Date(w.bFrom); aToD.setUTCDate(aToD.getUTCDate() - 1); w.aTo = ymd(aToD);
  // type:article で論文だけに絞る（標本・データセット等の大量登録で数がゆがむのを防ぐ）
  const fA = `from_publication_date:${w.aFrom},to_publication_date:${w.aTo},type:article`;
  const fB = `from_publication_date:${w.bFrom},to_publication_date:${w.bTo},type:article`;
  log('topics meta');
  const topics = await oaListAll('topics', { select: 'id,display_name,field' });
  const meta = {};
  for (const t of topics) meta[oaShort(t.id)] = { name: t.display_name, field: t.field?.display_name || '' };
  const fgrpRaw = async (f) => oaGroupAll(f, 'primary_topic.field.id');
  const fieldsB = await fgrpRaw(fB);
  const fieldIds = fieldsB.map(g => oaShort(g.key));
  const fname = Object.fromEntries(fieldsB.map(g => [oaShort(g.key), g.key_display_name]));
  // テーマ別の件数。キーなしでは1回200件までなので分野ごとに分けて取り、200件で切れた分野は capped に記録する
  const grp = async (f) => {
    const map = {}, capped = {};
    for (const fid of fieldIds) {
      const g = await oaGroupAll(`${f},primary_topic.field.id:${fid}`, 'primary_topic.id');
      if (!g.capped) { for (const x of g) map[oaShort(x.key)] = x.count; continue; }
      // 200件で切れた分野（医学など）は、さらに小分野ごとに分けて取り直す
      const subs = await oaGroupAll(`${f},primary_topic.field.id:${fid}`, 'primary_topic.subfield.id');
      for (const sf of subs) {
        const h = await oaGroupAll(`${f},primary_topic.subfield.id:${oaShort(sf.key)}`, 'primary_topic.id');
        for (const x of h) map[oaShort(x.key)] = x.count;
        if (h.capped) capped[fname[fid]] = Math.max(capped[fname[fid]] || 0, h.minCount);
      }
      if (subs.capped) capped[fname[fid]] = Math.max(capped[fname[fid]] || 0, 1);
    }
    return { map, capped };
  };
  log('window A'); const A = await grp(fA);
  log('window B'); const B = await grp(fB);
  log('Japan A'); const JA = await grp(fA + ',authorships.countries:JP');
  log('Japan B'); const JB = await grp(fB + ',authorships.countries:JP');
  const fgrp = async (f) => Object.fromEntries((await fgrpRaw(f)).map(g => [g.key_display_name, g.count]));
  const FA = await fgrp(fA), FB = Object.fromEntries(fieldsB.map(g => [g.key_display_name, g.count])), FJA = await fgrp(fA + ',authorships.countries:JP'), FJB = await fgrp(fB + ',authorships.countries:JP');
  return { windows: w, meta, A, B, JA, JB, FA, FB, FJA, FJB };
}

const MIN_BASE = 300;

// 取れなかった（200件の打ち切りより下の）値は 0 ではなく「不明」として扱う
function val(w, id, field) {
  if (w.map[id] != null) return w.map[id];
  return w.capped[field] != null ? null : 0;
}

export function build(raw) {
  const ids = new Set([...Object.keys(raw.A.map), ...Object.keys(raw.B.map)]);
  const rows = [];
  for (const id of ids) {
    const m = raw.meta[id]; if (!m) continue;
    const a = val(raw.A, id, m.field), b = val(raw.B, id, m.field), ja = val(raw.JA, id, m.field), jb = val(raw.JB, id, m.field);
    if (b == null) continue;
    rows.push({
      key: id, name: m.name, field: fieldI18n(m.field), a, b,
      growth: a != null && a >= MIN_BASE ? round((b / a - 1) * 100, 1) : null,
      diff: a != null ? b - a : null,
      jpShare: b && jb != null ? round(jb / b * 100, 2) : null,
      jpGrowth: ja != null && jb != null && ja >= 30 ? round((jb / ja - 1) * 100, 1) : null,
      url: `https://openalex.org/topics/${id}`,
    });
  }
  // 全体の伸びと日本の平均割合は分野別の合計（打ち切りの影響を受けない）から計算する
  const sum = o => Object.values(o).reduce((s, x) => s + x, 0);
  const totA = sum(raw.FA), totB = sum(raw.FB), jpTotB = sum(raw.FJB);
  const worldGrowth = round((totB / totA - 1) * 100, 1);
  const jpAvgShare = round(jpTotB / totB * 100, 2);
  const eligible = rows.filter(r => r.growth != null);
  const rising = [...eligible].sort((x, y) => y.growth - x.growth).slice(0, 100);
  const falling = [...eligible].sort((x, y) => x.growth - y.growth).slice(0, 100);
  // 日本が乗り遅れ：伸び率上位300テーマのうち、日本の割合が平均の半分未満
  const top300 = [...eligible].sort((x, y) => y.growth - x.growth).slice(0, 300);
  const missed = top300.filter(r => r.jpShare != null && r.jpShare < jpAvgShare / 2 && r.b >= 500).sort((x, y) => x.jpShare - y.jpShare).slice(0, 60);
  const jpStrong = eligible.filter(r => r.b >= 500 && r.jpShare != null).sort((x, y) => y.jpShare - x.jpShare).slice(0, 60);
  const fields = Object.keys(raw.FB).map(f => ({
    key: f, field: fieldI18n(f), a: raw.FA[f] || 0, b: raw.FB[f] || 0,
    growth: raw.FA[f] ? round((raw.FB[f] / raw.FA[f] - 1) * 100, 1) : null,
    jpShare: raw.FB[f] ? round((raw.FJB[f] || 0) / raw.FB[f] * 100, 2) : null,
    jpGrowth: raw.FJA[f] ? round(((raw.FJB[f] || 0) / raw.FJA[f] - 1) * 100, 1) : null,
  }));
  const w = raw.windows;
  const period = { ja: `${w.bFrom}〜${w.bTo} と ${w.aFrom}〜${w.aTo} の比較`, en: `${w.bFrom}–${w.bTo} vs ${w.aFrom}–${w.aTo}`, zh: `${w.bFrom}至${w.bTo} 对比 ${w.aFrom}至${w.aTo}`, ko: `${w.bFrom}~${w.bTo} 대 ${w.aFrom}~${w.aTo}`, es: `${w.bFrom}–${w.bTo} frente a ${w.aFrom}–${w.aTo}` };
  const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });
  const cTopic = { key: 'name', type: 'text', link: 'url', label: L('研究テーマ', 'Topic', '研究主题', '연구 주제', 'Tema') };
  const cField = { key: 'field', type: 'i18n', label: L('分野', 'Field', '领域', '분야', 'Campo') };
  const cA = { key: 'a', type: 'num', noOutlier: true, label: L('前の12か月', 'Prior 12 mo', '前12个月', '이전 12개월', '12 meses previos') };
  const cB = { key: 'b', type: 'num', noOutlier: true, label: L('直近12か月', 'Latest 12 mo', '最近12个月', '최근 12개월', 'Últimos 12 meses') };
  const cG = { key: 'growth', type: 'pct', signed: true, bar: true, label: L('伸び率', 'Growth', '增长率', '증가율', 'Crecimiento') };
  const cJ = { key: 'jpShare', type: 'pct', digits: 2, bar: true, label: L('日本の割合', 'Japan share', '日本占比', '일본 비율', 'Cuota de Japón') };
  const cJG = { key: 'jpGrowth', type: 'pct', signed: true, label: L('日本の伸び率', 'Japan growth', '日本增长率', '일본 증가율', 'Crecimiento de Japón') };
  return {
    period,
    stats: { worldGrowth, jpAvgShare, topics: rows.length },
    views: [
      { id: 'rising', title: L('急上昇の研究 TOP100', 'Fastest-rising topics, top 100', '增长最快的研究 TOP100', '급상승 연구 TOP100', 'Temas en mayor auge (top 100)'),
        desc: L(`論文数がいちばん増えたテーマ。世界全体の伸びは ${worldGrowth}%。`, `Topics whose paper counts grew the most. All research grew ${worldGrowth}%.`, `论文数增长最多的主题。全球整体增长 ${worldGrowth}%。`, `논문 수가 가장 많이 늘어난 주제. 전 세계 전체 증가율은 ${worldGrowth}%.`, `Temas cuyo número de artículos más creció. El total mundial creció un ${worldGrowth}%.`),
        columns: [cTopic, cField, cA, cB, cG, cJ], rows: rising, sort: { key: 'growth', dir: -1 } },
      { id: 'falling', title: L('消えていく研究 TOP100', 'Fastest-fading topics, top 100', '消退最快的研究 TOP100', '사라지는 연구 TOP100', 'Temas que más se apagan (top 100)'),
        desc: L('論文数がいちばん減ったテーマ。ブームの終わりか、呼び名が変わっただけか。', 'Topics whose paper counts fell the most — a boom ending, or just a new name?', '论文数下降最多的主题——热潮结束，还是只是换了名字？', '논문 수가 가장 많이 줄어든 주제. 붐이 끝났을까, 이름만 바뀌었을까?', 'Temas cuyo número de artículos más cayó: ¿fin de una moda o solo un cambio de nombre?'),
        columns: [cTopic, cField, cA, cB, cG, cJ], rows: falling, sort: { key: 'growth', dir: 1 } },
      { id: 'japan-missed', title: L('日本が乗り遅れている急成長テーマ', 'Booming topics where Japan is missing', '日本落后的快速增长主题', '일본이 뒤처진 급성장 주제', 'Temas en auge donde Japón está ausente'),
        desc: L(`伸び率上位300テーマのうち、日本の割合が平均（${jpAvgShare}%）の半分に届かないもの。`, `Among the 300 fastest-growing topics, those where Japan’s share is below half its average (${jpAvgShare}%).`, `在增长最快的300个主题中，日本占比不到其平均值（${jpAvgShare}%）一半的主题。`, `증가율 상위 300개 주제 중 일본 비율이 평균(${jpAvgShare}%)의 절반에 못 미치는 주제.`, `Entre los 300 temas de mayor crecimiento, aquellos donde la cuota de Japón no llega a la mitad de su media (${jpAvgShare}%).`),
        columns: [cTopic, cField, cB, cG, cJ], rows: missed, minRows: 3, sort: { key: 'jpShare', dir: 1 } },
      { id: 'japan-strong', title: L('日本の割合が高い研究', 'Where Japan punches above its weight', '日本占比高的研究', '일본 비율이 높은 연구', 'Donde Japón destaca'),
        desc: L(`直近12か月で500本以上あるテーマのうち、日本の割合が高い順。平均は ${jpAvgShare}%。`, `Topics with 500+ papers in the latest 12 months, by Japan share (average ${jpAvgShare}%).`, `最近12个月论文500篇以上的主题，按日本占比排序（平均 ${jpAvgShare}%）。`, `최근 12개월 500편 이상인 주제를 일본 비율 순으로(평균 ${jpAvgShare}%).`, `Temas con más de 500 artículos en los últimos 12 meses, por cuota de Japón (media ${jpAvgShare}%).`),
        columns: [cTopic, cField, cB, cG, cJ, cJG], rows: jpStrong, sort: { key: 'jpShare', dir: -1 } },
      { id: 'fields', title: L('26分野の伸び率', 'Growth of the 26 fields', '26个领域的增长率', '26개 분야의 증가율', 'Crecimiento de los 26 campos'),
        desc: L('分野ごとの論文数の伸びと、日本の伸び。', 'Paper growth by field, worldwide and for Japan.', '各领域论文增长率，全球与日本。', '분야별 논문 증가율(전 세계·일본).', 'Crecimiento por campo, mundial y de Japón.'),
        columns: [cField, cA, cB, cG, cJ, cJG], rows: fields, minRows: 5, sort: { key: 'growth', dir: -1 } },
    ],
  };
}

// サイト固有の点検：OpenAlex は誤った絞り込みを黙って無視し全件を返すことがあるので、全体の伸びがありえない値なら止める
export function selfCheck(out, add) {
  const g = out.stats.worldGrowth;
  if (g == null || g > 40 || g < -20) add('error', `論文全体の1年の伸びが ${g}%。絞り込みが効いていないか、登録の急増を疑う`);
  if (!(out.stats.jpAvgShare > 1.5 && out.stats.jpAvgShare < 10)) add('error', `日本の平均割合が ${out.stats.jpAvgShare}%。集計の誤りを疑う`);
}

// 見出し（各言語で事実だけを短く）。プロモ文句は書かない
export function headlines(out) {
  const v = Object.fromEntries(out.views.map(x => [x.id, x]));
  const r = v.rising.rows[0], f = v.falling.rows[0], m = v['japan-missed'].rows[0];
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  if (r) { h.ja.push(`いちばん伸びた研究は「${r.name}」、1年で${r.growth}%増。`); h.en.push(`Fastest-rising topic: “${r.name}”, up ${r.growth}% in a year.`); h.zh.push(`增长最快的研究是“${r.name}”，一年增长 ${r.growth}%。`); h.ko.push(`가장 많이 늘어난 연구는 “${r.name}”, 1년 새 ${r.growth}% 증가.`); h.es.push(`El tema que más crece: «${r.name}», +${r.growth}% en un año.`); }
  if (f) { h.ja.push(`いちばん減った研究は「${f.name}」、${f.growth}%。`); h.en.push(`Fastest-fading: “${f.name}”, ${f.growth}%.`); h.zh.push(`下降最多的是“${f.name}”，${f.growth}%。`); h.ko.push(`가장 많이 줄어든 연구는 “${f.name}”, ${f.growth}%.`); h.es.push(`El que más cae: «${f.name}», ${f.growth}%.`); }
  if (m) { h.ja.push(`急成長中の「${m.name}」で、日本の論文は${m.jpShare}%しかない。`); h.en.push(`In booming “${m.name}”, Japan has only ${m.jpShare}% of papers.`); h.zh.push(`在快速增长的“${m.name}”中，日本论文只占 ${m.jpShare}%。`); h.ko.push(`급성장 중인 “${m.name}”에서 일본 논문은 ${m.jpShare}%뿐.`); h.es.push(`En el emergente «${m.name}», Japón solo tiene el ${m.jpShare}% de los artículos.`); }
  return h;
}
