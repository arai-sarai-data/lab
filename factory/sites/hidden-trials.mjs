// サイト：終わったのに結果を出さない臨床試験（ClinicalTrials.gov API v2、キー不要）
import { getJSON, round, ymd, log, sleep } from '../lib.mjs';

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });
const API = 'https://clinicaltrials.gov/api/v2/studies';
const MIN_TRIALS = 15;   // 順位に入れる最低の試験数（少ないと1件で割合が大きく動く）
const YEARS = 5;         // 対象期間の長さ
const LAG = 2;           // 完了から何年たったものを見るか（法律上の期限1年＋延長の余裕）

// 日本に本社がある製薬会社とその米国子会社（行を強調表示するため。名前は ClinicalTrials.gov の登録どおりに前方一致）
const JP_SPONSORS = ['Takeda', 'Daiichi Sankyo', 'Astellas', 'Otsuka', 'Eisai', 'Chugai', 'Shionogi', 'Kyowa Kirin', 'Sumitomo', 'Ono Pharmaceutical', 'Mitsubishi Tanabe', 'Kowa', 'Santen', 'Kissei', 'Meiji Seika', 'Taiho', 'Nippon Shinyaku', 'Sunovion'];
const isJP = name => JP_SPONSORS.some(p => name.startsWith(p));

const CLASS_I18N = {
  INDUSTRY: L('企業', 'Industry', '企业', '기업', 'Industria'),
  OTHER: L('大学・病院など', 'Universities, hospitals, etc.', '大学、医院等', '대학·병원 등', 'Universidades, hospitales, etc.'),
  NIH: L('米国立衛生研究所（NIH）', 'US National Institutes of Health (NIH)', '美国国立卫生研究院（NIH）', '미국 국립보건원(NIH)', 'Institutos Nacionales de Salud de EE. UU. (NIH)'),
  FED: L('米国の連邦機関（NIH以外）', 'Other US federal agencies', '美国其他联邦机构', '기타 미국 연방 기관', 'Otras agencias federales de EE. UU.'),
  OTHER_GOV: L('その他の政府機関', 'Other government bodies', '其他政府机构', '기타 정부 기관', 'Otros organismos públicos'),
  NETWORK: L('研究ネットワーク', 'Research networks', '研究网络', '연구 네트워크', 'Redes de investigación'),
  INDIV: L('個人', 'Individuals', '个人', '개인', 'Particulares'),
  UNKNOWN: L('不明', 'Unknown', '不明', '미상', 'Desconocido'),
};

export const meta = {
  id: 'hidden-trials',
  order: 30,
  dataVersion: 1,
  title: L('終わったのに結果を出さない臨床試験', 'Finished Trials, Missing Results', '已完成却不公布结果的临床试验', '끝났는데 결과를 내지 않는 임상시험', 'Ensayos terminados sin resultados publicados'),
  tagline: L(
    '米国で行われた薬などの臨床試験のうち、終わってから2年以上たっても公的な登録簿に結果が載っていない割合を、実施した企業・大学ごとに並べる。',
    'For clinical trials run in the US, the share that still have no results on the public registry two or more years after finishing — ranked by the company or university in charge.',
    '在美国进行的药物等临床试验中，完成两年以上仍未在公共登记库公布结果的比例，按负责的企业和大学排名。',
    '미국에서 진행된 약 등의 임상시험 중 끝난 지 2년이 넘도록 공공 등록부에 결과가 올라오지 않은 비율을 책임 기업·대학별로 줄 세웠습니다.',
    'De los ensayos clínicos realizados en EE. UU., la proporción que sigue sin resultados en el registro público dos o más años después de terminar, por empresa o universidad responsable.'),
  sources: [
    { name: 'ClinicalTrials.gov API v2 (U.S. National Library of Medicine)', url: 'https://clinicaltrials.gov/data-api/api' },
  ],
  method: L(
    `ClinicalTrials.gov に登録された介入試験のうち、第2〜4相で、米国内に実施施設があり、状態が「完了」で、主要な評価の完了日が${LAG + YEARS}年前から${LAG}年前までのものを数えた。米国の法律（FDAAA 801）は多くの試験に完了から原則1年以内の結果登録を求めるため、米国内の試験に限って同じ条件で比べている。ただし延長や対象外の試験もあり、未登録がすぐ違反という意味ではない。論文など別の場所で公表されている場合もある。「1年以内」は主要な評価の完了日から結果を最初に提出した日までが365日以内のもの（掲載は審査のあとなので遅れる）（日が無い日付は月末とみなす）。実施責任者（lead sponsor）の名前は登録のとおりで、親会社・子会社はまとめていない。試験が${MIN_TRIALS}件未満の実施者は順位から除く。`,
    `We count interventional Phase 2–4 trials on ClinicalTrials.gov with at least one US site, status “Completed”, and a primary completion date between ${LAG + YEARS} and ${LAG} years ago. US law (FDAAA 801) generally requires results for many such trials within one year of primary completion, so we compare US trials under the same rules. Extensions and exempt trials exist, so missing results do not by themselves mean a violation, and results may be published elsewhere (e.g. journals). “Within one year” = results first submitted within 365 days of primary completion (posting comes later, after review) (dates without a day are taken as month-end). Lead sponsor names are as registered; parent companies and subsidiaries are not merged. Sponsors with fewer than ${MIN_TRIALS} trials are excluded.`,
    `统计 ClinicalTrials.gov 上登记的第2–4期干预性试验，条件为在美国至少有一个试验点、状态为“已完成”、主要完成日期在${LAG + YEARS}年前至${LAG}年前之间。美国法律（FDAAA 801）一般要求许多此类试验在主要完成后1年内登记结果，因此仅比较同一规则下的美国试验。存在延期和豁免，未登记不等于违法，结果也可能在期刊等其他地方发表。“1年内”＝自主要完成日起365天内首次提交结果（公布需经审核，会更晚）（无具体日的日期按月末计）。申办方名称按登记原样，未合并母公司与子公司。试验少于${MIN_TRIALS}项的申办方不参与排名。`,
    `ClinicalTrials.gov에 등록된 2~4상 중재 시험 중 미국 내 시험 기관이 있고, 상태가 '완료'이며, 주요 평가 완료일이 ${LAG + YEARS}년 전~${LAG}년 전인 것을 셌습니다. 미국 법(FDAAA 801)은 많은 시험에 원칙적으로 완료 후 1년 이내 결과 등록을 요구하므로 같은 조건의 미국 내 시험끼리 비교합니다. 연장·면제 시험도 있어 미등록이 곧 위반은 아니며, 논문 등 다른 곳에 공개된 경우도 있습니다. '1년 이내'는 주요 평가 완료일부터 결과 첫 제출일까지 365일 이내(게시는 심사 후라 더 늦음)(일이 없는 날짜는 월말로 간주). 책임 기관(lead sponsor) 이름은 등록 그대로이며 모회사·자회사는 합치지 않았습니다. 시험이 ${MIN_TRIALS}건 미만인 기관은 순위에서 제외합니다.`,
    `Contamos los ensayos intervencionales de fase 2–4 de ClinicalTrials.gov con al menos un centro en EE. UU., estado «Completado» y fecha de finalización primaria de hace entre ${LAG + YEARS} y ${LAG} años. La ley estadounidense (FDAAA 801) exige en general publicar resultados de muchos de estos ensayos en un año, por lo que comparamos ensayos de EE. UU. con las mismas reglas. Hay prórrogas y exenciones, así que la falta de resultados no implica por sí sola una infracción, y pueden haberse publicado en otro lugar (p. ej., revistas). «En un año» = resultados enviados por primera vez en 365 días desde la finalización primaria (la publicación llega después de la revisión) (las fechas sin día se toman como fin de mes). Los nombres de los patrocinadores son los registrados; no se agrupan matrices y filiales. Se excluyen los patrocinadores con menos de ${MIN_TRIALS} ensayos.`),
};

// 'YYYY-MM' は月末とみなす（実施者に有利な側に寄せる）
function toDate(s) {
  if (!s) return null;
  if (/^\d{4}-\d{2}$/.test(s)) { const [y, m] = s.split('-').map(Number); return new Date(Date.UTC(y, m, 0)); }
  const d = new Date(s + 'T00:00:00Z');
  return isNaN(d) ? null : d;
}

export async function collect() {
  const end = new Date(); end.setUTCFullYear(end.getUTCFullYear() - LAG);
  const start = new Date(end); start.setUTCFullYear(start.getUTCFullYear() - YEARS);
  const adv = `AREA[StudyType]INTERVENTIONAL AND AREA[PrimaryCompletionDate]RANGE[${ymd(start)},${ymd(end)}] AND (AREA[Phase]PHASE2 OR AREA[Phase]PHASE3 OR AREA[Phase]PHASE4) AND AREA[LocationCountry]"United States"`;
  const sponsors = {}, classes = {}, years = {};
  const bump = (o, k, extra) => (o[k] ||= { n: 0, res: 0, ontime: 0, ...extra });
  let token = null, pages = 0, total = 0;
  do {
    const q = new URLSearchParams({
      'filter.overallStatus': 'COMPLETED', 'filter.advanced': adv, pageSize: '1000', countTotal: 'true',
      fields: 'NCTId,LeadSponsorName,LeadSponsorClass,PrimaryCompletionDate,ResultsFirstSubmitDate,HasResults',
    });
    if (token) q.set('pageToken', token);
    const j = await getJSON(`${API}?${q}`);
    if (j.totalCount != null) total = j.totalCount;
    for (const s of j.studies || []) {
      const p = s.protocolSection || {};
      const name = p.sponsorCollaboratorsModule?.leadSponsor?.name || '(unknown)';
      const cls = p.sponsorCollaboratorsModule?.leadSponsor?.class || 'UNKNOWN';
      const pc = toDate(p.statusModule?.primaryCompletionDateStruct?.date);
      const rf = toDate(p.statusModule?.resultsFirstSubmitDate);  // 法律上の期限は「提出」で数える（掲載は審査のあと）
      const has = !!s.hasResults;
      const ontime = has && pc && rf && (rf - pc) / 864e5 <= 365;
      for (const o of [bump(sponsors, name, { cls }), bump(classes, cls), pc ? bump(years, String(pc.getUTCFullYear())) : null]) {
        if (!o) continue;
        o.n++; if (has) o.res++; if (ontime) o.ontime++;
      }
    }
    token = j.nextPageToken || null;
    pages++;
    log('trials page', pages, Object.keys(sponsors).length);
    await sleep(300);
  } while (token && pages < 60);
  return { from: ymd(start), to: ymd(end), total, sponsors, classes, years };
}

const SIZE_BANDS = [[1, 4, L('1〜4件', '1–4 trials', '1–4项', '1~4건', '1–4 ensayos')], [5, 14, L('5〜14件', '5–14 trials', '5–14项', '5~14건', '5–14 ensayos')], [15, 49, L('15〜49件', '15–49 trials', '15–49项', '15~49건', '15–49 ensayos')], [50, Infinity, L('50件以上', '50+ trials', '50项以上', '50건 이상', '50+ ensayos')]];
function sizeRows(sponsors) {
  return SIZE_BANDS.map(([lo, hi, label]) => {
    const o = { n: 0, res: 0, ontime: 0, k: 0 };
    for (const s of Object.values(sponsors)) if (s.n >= lo && s.n <= hi) { o.n += s.n; o.res += s.res; o.ontime += s.ontime; o.k++; }
    return { key: `size${lo}`, group: label, n: o.n, missing: o.n ? round((o.n - o.res) / o.n * 100, 1) : null, ontime: o.n ? round(o.ontime / o.n * 100, 1) : null };
  }).filter(r => r.n >= MIN_TRIALS);
}

export function build(raw) {
  const pct = (a, b) => (b ? round(a / b * 100, 1) : null);
  const row = (key, o, extra) => ({ key, ...extra, n: o.n, missing: pct(o.n - o.res, o.n), ontime: pct(o.ontime, o.n) });
  const sp = Object.entries(raw.sponsors).filter(([, o]) => o.n >= MIN_TRIALS)
    .map(([name, o]) => row(name, o, { name, cls: CLASS_I18N[o.cls] || CLASS_I18N.UNKNOWN, isInd: o.cls === 'INDUSTRY', ...(isJP(name) ? { country: 'JP' } : {}) }));
  const sum = Object.values(raw.classes).reduce((a, o) => ({ n: a.n + o.n, res: a.res + o.res, ontime: a.ontime + o.ontime }), { n: 0, res: 0, ontime: 0 });
  const allMissing = pct(sum.n - sum.res, sum.n), allOntime = pct(sum.ontime, sum.n);

  const cName = { key: 'name', type: 'text', label: L('実施者（lead sponsor）', 'Lead sponsor', '申办方', '책임 기관', 'Patrocinador') };
  const cCls = { key: 'cls', type: 'i18n', label: L('種類', 'Type', '类型', '유형', 'Tipo') };
  const cN = { key: 'n', type: 'num', noOutlier: true, label: L('完了した試験', 'Completed trials', '已完成试验', '완료된 시험', 'Ensayos completados') };
  const cMiss = { key: 'missing', type: 'pct', bar: true, label: L('結果が未登録', 'No results posted', '未公布结果', '결과 미등록', 'Sin resultados') };
  const cOn = { key: 'ontime', type: 'pct', bar: true, label: L('1年以内に提出', 'Submitted within 1 year', '1年内提交', '1년 이내 제출', 'Enviados en 1 año') };
  const cGroup = { key: 'group', type: 'i18n', label: L('区分', 'Group', '分类', '구분', 'Grupo') };
  const cYear = { key: 'year', type: 'text', label: L('主要な評価の完了年', 'Primary completion year', '主要完成年份', '주요 평가 완료 연도', 'Año de finalización primaria') };
  const spCols = [cName, cCls, cN, cMiss, cOn];

  const views = [
    { id: 'industry', title: L('企業：結果が未登録の割合', 'Companies: share with no results', '企业：未公布结果的比例', '기업: 결과 미등록 비율', 'Empresas: proporción sin resultados'),
      desc: L(`完了から${LAG}年以上たっても ClinicalTrials.gov に結果が載っていない試験の割合（企業、試験${MIN_TRIALS}件以上）。全体では ${allMissing}%。`, `Share of trials with no results on ClinicalTrials.gov ${LAG}+ years after completion (companies with ${MIN_TRIALS}+ trials). Overall: ${allMissing}%.`, `完成${LAG}年以上仍未在 ClinicalTrials.gov 公布结果的试验比例（企业，${MIN_TRIALS}项以上）。整体为 ${allMissing}%。`, `완료 후 ${LAG}년 이상 지나도 ClinicalTrials.gov에 결과가 없는 시험 비율(기업, ${MIN_TRIALS}건 이상). 전체 ${allMissing}%.`, `Proporción de ensayos sin resultados en ClinicalTrials.gov ${LAG}+ años después de terminar (empresas con ${MIN_TRIALS}+ ensayos). Total: ${allMissing}%.`),
      columns: spCols, rows: sp.filter(r => r.isInd), sort: { key: 'missing', dir: -1 }, highlight: 'JP' },
    { id: 'academic', title: L('大学・病院・公的機関：結果が未登録の割合', 'Universities, hospitals and public bodies: share with no results', '大学、医院和公共机构：未公布结果的比例', '대학·병원·공공기관: 결과 미등록 비율', 'Universidades, hospitales y organismos públicos: proporción sin resultados'),
      desc: L(`企業以外の実施者（試験${MIN_TRIALS}件以上）。全体では ${allMissing}%。`, `Non-industry sponsors with ${MIN_TRIALS}+ trials. Overall: ${allMissing}%.`, `非企业申办方（${MIN_TRIALS}项以上）。整体为 ${allMissing}%。`, `기업이 아닌 책임 기관(${MIN_TRIALS}건 이상). 전체 ${allMissing}%.`, `Patrocinadores no industriales con ${MIN_TRIALS}+ ensayos. Total: ${allMissing}%.`),
      columns: spCols, rows: sp.filter(r => !r.isInd), sort: { key: 'missing', dir: -1 } },
    { id: 'late', title: L('1年以内に結果を提出した割合（低い順）', 'Results submitted within a year (lowest first)', '1年内提交结果的比例（由低到高）', '1년 이내 결과 제출 비율(낮은 순)', 'Resultados enviados en un año (de menor a mayor)'),
      desc: L(`主要な評価の完了から365日以内に結果を提出した試験の割合。全体では ${allOntime}%。`, `Share of trials whose results were submitted within 365 days of primary completion. Overall: ${allOntime}%.`, `自主要完成起365天内提交结果的试验比例。整体为 ${allOntime}%。`, `주요 평가 완료 후 365일 이내에 결과를 제출한 시험 비율. 전체 ${allOntime}%.`, `Proporción de ensayos con resultados enviados en 365 días. Total: ${allOntime}%.`),
      columns: spCols, rows: sp.map(r => ({ ...r })), sort: { key: 'ontime', dir: 1 }, highlight: 'JP' },
    { id: 'by-type', title: L('実施者の種類別', 'By type of sponsor', '按申办方类型', '책임 기관 유형별', 'Por tipo de patrocinador'),
      desc: L('企業・大学・政府機関などで、結果を出す割合はどう違うか。', 'How results reporting differs between companies, universities and government bodies.', '企业、大学和政府机构在公布结果上的差别。', '기업·대학·정부기관 등에서 결과 등록 비율이 어떻게 다른가.', 'Cómo difiere la publicación de resultados entre empresas, universidades y organismos públicos.'),
      columns: [cGroup, cN, cMiss, cOn], minRows: 3,
      rows: Object.entries(raw.classes).filter(([, o]) => o.n >= MIN_TRIALS).map(([k, o]) => row(k, o, { group: CLASS_I18N[k] || CLASS_I18N.UNKNOWN })), sort: { key: 'missing', dir: -1 } },
    { id: 'by-size', title: L('実施者の規模別', 'By sponsor size', '按申办方规模', '책임 기관 규모별', 'Por tamaño del patrocinador'),
      desc: L('期間中に完了した試験の数で実施者を分けて比べた。', 'Sponsors grouped by how many trials they completed in the period.', '按期间内完成的试验数量对申办方分组。', '기간 중 완료한 시험 수로 책임 기관을 나눴습니다.', 'Patrocinadores agrupados según cuántos ensayos completaron en el periodo.'),
      columns: [cGroup, cN, cMiss, cOn], minRows: 3, rows: sizeRows(raw.sponsors).map(r => ({ ...r })), sort: { key: 'missing', dir: -1 } },
    { id: 'by-year', title: L('完了した年別', 'By year of completion', '按完成年份', '완료 연도별', 'Por año de finalización'),
      desc: L('最近の試験ほど結果を出すようになっているか。', 'Are more recent trials better at reporting?', '越新的试验是否越常公布结果？', '최근 시험일수록 결과를 더 잘 내는가.', '¿Publican más resultados los ensayos más recientes?'),
      columns: [cYear, cN, cMiss, cOn], minRows: 4,
      rows: Object.entries(raw.years).filter(([, o]) => o.n >= 100).map(([y, o]) => row(y, o, { year: y })), sort: { key: 'year', dir: 1 } },
  ];
  for (const v of views) for (const r of v.rows) delete r.isInd;
  return {
    period: L(`主要な評価の完了日 ${raw.from}〜${raw.to}`, `Primary completion ${raw.from} to ${raw.to}`, `主要完成日期 ${raw.from}至${raw.to}`, `주요 평가 완료일 ${raw.from}~${raw.to}`, `Finalización primaria del ${raw.from} al ${raw.to}`),
    stats: { trials: sum.n, total: raw.total, allMissing, allOntime, sponsors: sp.length },
    views,
  };
}

export function selfCheck(out, add) {
  const s = out.stats;
  if (!(s.trials > 2000)) add('error', `試験が ${s.trials} 件しかない。絞り込みの不具合を疑う`);
  if (s.total && Math.abs(s.total - s.trials) > s.total * 0.02) add('error', `APIの総数 ${s.total} と集めた件数 ${s.trials} が合わない（ページ送りの途中で止まった疑い）`);
  if (!(s.allMissing > 1 && s.allMissing < 80)) add('error', `未登録の割合 ${s.allMissing}% はありえない値`);
  const ind = out.views.find(v => v.id === 'industry');
  if (ind.rows.length < 10) add('error', `企業の行が ${ind.rows.length} 行しかない`);
}

const sortBy = v => [...v.rows].sort((a, b) => (a[v.sort.key] - b[v.sort.key]) * v.sort.dir || String(a.key).localeCompare(String(b.key)));
export function headlines(out) {
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  const t = out.views.find(v => v.id === 'by-type');
  const ind = t.rows.find(r => r.key === 'INDUSTRY'), oth = t.rows.find(r => r.key === 'OTHER');
  if (ind && oth) {
    h.ja.push(`米国内の臨床試験で、完了から2年以上たっても結果が未登録なのは、企業が${ind.missing}%、大学・病院などが${oth.missing}%。`);
    h.en.push(`US clinical trials still without results 2+ years after completion: ${ind.missing}% for companies, ${oth.missing}% for universities and hospitals.`);
    h.zh.push(`美国临床试验完成2年以上仍未公布结果的比例：企业${ind.missing}%，大学和医院等${oth.missing}%。`);
    h.ko.push(`미국 임상시험 중 완료 2년이 지나도 결과 미등록: 기업 ${ind.missing}%, 대학·병원 등 ${oth.missing}%.`);
    h.es.push(`Ensayos en EE. UU. sin resultados 2+ años después de terminar: ${ind.missing}% en empresas y ${oth.missing}% en universidades y hospitales.`);
  }
  const sz = out.views.find(v => v.id === 'by-size').rows, small = sz.find(r => r.key === 'size1'), big = sz.find(r => r.key === 'size50');
  if (small && big) {
    h.ja.push(`試験が1〜4件の小さな実施者では${small.missing}%が未登録。50件以上の大手は${big.missing}%。`);
    h.en.push(`Small sponsors (1–4 trials): ${small.missing}% without results. Large sponsors (50+): ${big.missing}%.`);
    h.zh.push(`小型申办方（1–4项）未公布结果${small.missing}%，大型申办方（50项以上）${big.missing}%。`);
    h.ko.push(`시험 1~4건의 소규모 기관은 ${small.missing}%가 미등록, 50건 이상 대형 기관은 ${big.missing}%.`);
    h.es.push(`Patrocinadores pequeños (1–4 ensayos): ${small.missing}% sin resultados. Grandes (50+): ${big.missing}%.`);
  }
  const ac = sortBy(out.views.find(v => v.id === 'academic'))[0];
  if (ac) {
    h.ja.push(`企業以外で未登録の割合が最も高いのは ${ac.name}（${ac.n}件中${ac.missing}%）。`);
    h.en.push(`Highest share without results among non-industry sponsors: ${ac.name} (${ac.missing}% of ${ac.n}).`);
    h.zh.push(`非企业申办方中未公布结果比例最高：${ac.name}（${ac.n}项中${ac.missing}%）。`);
    h.ko.push(`비기업 기관 중 결과 미등록 비율 1위: ${ac.name}(${ac.n}건 중 ${ac.missing}%).`);
    h.es.push(`Mayor proporción sin resultados entre no industriales: ${ac.name} (${ac.missing}% de ${ac.n}).`);
  }
  const co = sortBy(out.views.find(v => v.id === 'industry'))[0];
  if (co) {
    h.ja.push(`企業で最も高いのは ${co.name}（${co.n}件中${co.missing}%）。`);
    h.en.push(`Highest among companies: ${co.name} (${co.missing}% of ${co.n}).`);
    h.zh.push(`企业中最高：${co.name}（${co.n}项中${co.missing}%）。`);
    h.ko.push(`기업 중 1위: ${co.name}(${co.n}건 중 ${co.missing}%).`);
    h.es.push(`Mayor entre empresas: ${co.name} (${co.missing}% de ${co.n}).`);
  }
  h.ja.push(`期限の目安の1年以内に結果を提出したのは全体の${out.stats.allOntime}%。`);
  h.en.push(`${out.stats.allOntime}% submitted results within the one-year benchmark.`);
  h.zh.push(`在1年期限内提交结果的占${out.stats.allOntime}%。`);
  h.ko.push(`기한 기준인 1년 이내에 결과를 제출한 시험은 전체의 ${out.stats.allOntime}%.`);
  h.es.push(`El ${out.stats.allOntime}% envió resultados en el plazo de referencia de un año.`);
  return h;
}

// 手元テスト用の模擬データ
export async function mock() {
  const r = (a, b) => Math.floor(a + Math.random() * (b - a));
  const sponsors = {}, classes = {}, years = {};
  const names = ['Pfizer', 'Takeda', 'Novartis', 'Eisai Inc.', 'Merck Sharp & Dohme LLC', 'AstraZeneca', 'Amgen', 'Gilead Sciences', 'Eli Lilly and Company', 'Sanofi', 'Bayer', 'AbbVie', 'Mayo Clinic', 'Stanford University', 'Yale University', 'Duke University', 'Emory University', 'Johns Hopkins University', 'University of Michigan', 'National Cancer Institute (NCI)', 'Northwestern University', 'M.D. Anderson Cancer Center'];
  names.forEach((n, i) => { const cls = i < 12 ? 'INDUSTRY' : i === 19 ? 'NIH' : 'OTHER'; const N = r(15, 200), res = r(N * 0.5, N), on = r(res * 0.4, res); sponsors[n] = { cls, n: N, res, ontime: on }; for (const o of [classes[cls] ||= { n: 0, res: 0, ontime: 0 }]) { o.n += N; o.res += res; o.ontime += on; } });
  for (let i = 0; i < 300; i++) { const N = r(1, 15), res = r(N * 0.5, N + 1), on = r(0, res + 1); sponsors[`Small sponsor ${i}`] = { cls: i % 2 ? 'INDUSTRY' : 'OTHER', n: N, res, ontime: on }; const o = classes[i % 2 ? 'INDUSTRY' : 'OTHER']; o.n += N; o.res += res; o.ontime += on; }
  for (let y = 2019; y <= 2024; y++) { const N = r(1000, 2500), res = r(N * .7, N); years[y] = { n: N, res, ontime: r(res * .5, res) }; }
  const total = Object.values(classes).reduce((a, o) => a + o.n, 0);
  return { from: '2019-11-30', to: '2024-11-30', total, sponsors, classes, years };
}
