// サイト：いま伸びている研究・消えていく研究（OpenAlex）
import { oaGroupAll, oaListAll, oaShort, ymd, monthsAgo, round, fieldI18n, log } from '../lib.mjs';

export const meta = {
  id: 'research-trend',
  order: 10,
  dataVersion: 4,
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
    ja: '主要な学術誌（OpenAlex の is_core）に載った論文（type:article）を、主テーマ（primary_topic）ごとに数え、直近の1年と前の年で比べた。地域の雑誌やデータベースの一括登録で数がゆがむのを避けるため、主要誌に絞っている。登録がほぼ終わった年どうしを比べ、毎週の更新で遅れて登録された論文も反映する。前の年が500本未満のテーマは伸び率の順位から外す。日本の割合は、著者に日本の機関が含まれる論文の割合。',
    en: 'We count articles (OpenAlex type:article) in core journals (OpenAlex is_core) by primary topic and compare the latest full year with the year before. Restricting to core journals avoids distortions from bulk registration of regional journals and databases. Weekly updates pick up late-indexed papers. Topics with fewer than 500 papers in the earlier year are excluded from growth rankings. Japan share = share of papers with at least one Japan-based author institution.',
    zh: '统计主要学术期刊（OpenAlex 的 is_core）上的论文（type:article），按主主题（primary_topic）比较最近一年与前一年。限定主要期刊，以避免地区期刊和数据库批量收录造成的失真。每周更新会反映延迟收录的论文。前一年少于500篇的主题不参与增长率排名。日本占比＝含日本机构作者的论文比例。',
    ko: '주요 학술지(OpenAlex is_core)에 실린 논문(type:article)을 주 주제(primary_topic)별로 세어 최근 1년과 그 전 해를 비교했습니다. 지역 학술지·데이터베이스의 일괄 등록으로 수가 왜곡되지 않도록 주요 학술지로 한정합니다. 매주 업데이트로 늦게 등록된 논문도 반영합니다. 전년 500편 미만 주제는 증가율 순위에서 제외합니다. 일본 비율은 일본 기관 저자가 포함된 논문의 비율입니다.',
    es: 'Contamos los artículos (OpenAlex type:article) de revistas principales (OpenAlex is_core) por tema principal y comparamos el último año completo con el anterior. Limitarnos a revistas principales evita distorsiones por la carga masiva de revistas regionales y bases de datos. Las actualizaciones semanales recogen artículos indexados con retraso. Los temas con menos de 500 artículos el año anterior no entran en las clasificaciones de crecimiento. Cuota de Japón = proporción de artículos con al menos una institución japonesa.',
  },
};

export async function collect() {
  // 完全な年どうしを比べる（1〜3月は前年の登録がまだ途中なので、もう1年さかのぼる）
  // 注意：OpenAlex は from_publication_date と is_core を組み合わせると絞り込みを黙って無視するため、年で絞る
  const now = new Date();
  const YB = now.getUTCFullYear() - (now.getUTCMonth() < 3 ? 2 : 1), YA = YB - 1;
  const w = { aFrom: `${YA}`, aTo: `${YA}`, bFrom: `${YB}`, bTo: `${YB}`, YA, YB };
  const CORE = ',type:article,primary_location.source.is_core:true';  // 主要誌の論文だけ
  const fA = `publication_year:${YA}${CORE}`;
  const fB = `publication_year:${YB}${CORE}`;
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

const MIN_BASE = 500;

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
  const period = { ja: `${w.YB}年と${w.YA}年の比較（主要誌の論文）`, en: `${w.YB} vs ${w.YA} (core-journal articles)`, zh: `${w.YB}年对比${w.YA}年（主要期刊论文）`, ko: `${w.YB}년 대 ${w.YA}년(주요 학술지 논문)`, es: `${w.YB} frente a ${w.YA} (artículos en revistas principales)` };
  const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });
  const cTopic = { key: 'name', type: 'text', link: 'url', label: L('研究テーマ', 'Topic', '研究主题', '연구 주제', 'Tema') };
  const cField = { key: 'field', type: 'i18n', label: L('分野', 'Field', '领域', '분야', 'Campo') };
  const cA = { key: 'a', type: 'num', noOutlier: true, label: L(`${w.YA}年`, `${w.YA}`, `${w.YA}年`, `${w.YA}년`, `${w.YA}`) };
  const cB = { key: 'b', type: 'num', noOutlier: true, label: L(`${w.YB}年`, `${w.YB}`, `${w.YB}年`, `${w.YB}년`, `${w.YB}`) };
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
        desc: L(`直近の年に500本以上あるテーマのうち、日本の割合が高い順。平均は ${jpAvgShare}%。`, `Topics with 500+ papers in the latest year, by Japan share (average ${jpAvgShare}%).`, `最近一年论文500篇以上的主题，按日本占比排序（平均 ${jpAvgShare}%）。`, `최근 1년 500편 이상인 주제를 일본 비율 순으로(평균 ${jpAvgShare}%).`, `Temas con más de 500 artículos en el último año, por cuota de Japón (media ${jpAvgShare}%).`),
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
