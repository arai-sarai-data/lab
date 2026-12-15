// サイト：途中で打ち切られた臨床試験は、なぜ止まったのか（ClinicalTrials.gov API v2 の WhyStopped、キー不要）
import { getJSON, round, ymd, log, sleep } from '../lib.mjs';

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });
const API = 'https://clinicaltrials.gov/api/v2/studies';
const MIN_TRIALS = 12;   // 順位に入れる最低の中止試験数（少ないと1件で割合が大きく動く）
const YEARS = 8;         // 対象期間の長さ
const LAG = 1;           // 終了日が何年前までのものを見るか

// 日本に本社がある製薬会社とその米国子会社（行を強調表示するため。名前は ClinicalTrials.gov の登録どおりに前方一致）
const JP_SPONSORS = ['Takeda', 'Daiichi Sankyo', 'Astellas', 'Otsuka', 'Eisai', 'Chugai', 'Shionogi', 'Kyowa Kirin', 'Sumitomo', 'Ono Pharmaceutical', 'Mitsubishi Tanabe', 'Kowa', 'Santen', 'Kissei', 'Meiji Seika', 'Taiho', 'Nippon Shinyaku', 'Sunovion'];
const isJP = name => JP_SPONSORS.some(p => name.startsWith(p));

// 止めた理由の分類。理由欄の英文に、上から順に最初に当てはまった分類をつける（機械的な分類で、言い回しによる取りこぼしがある）
const CATS = [
  { key: 'safety', re: /safety|adverse|toxic|side effect|death|\bharm|unacceptable|serious event|\bSAE\b/i },
  { key: 'efficacy', re: /futil|efficacy|ineffective|not effective|lack of (effect|benefit)|no (benefit|effect)|interim analys|did not (meet|show)|failed to (meet|show)|endpoint|\bDSMB\b|\bDMC\b|data monitoring/i },
  { key: 'recruit', re: /enrol|enroll|recruit|accrual|accru|\bslow|low (participa|rate|number|patient|subject)|feasib|few (patients|subjects|participants)|participants? (were|was|could)|insufficient (number|participa|patient|subject)|unable to (find|enroll|recruit)/i },
  { key: 'business', re: /sponsor|business|strateg|commercial|fund|financ|budget|portfolio|priorit|corporate|company|development (plan|program)|resource|licen[sc]|acqui|merger|contract|grant|cost|reorgani[sz]|restructur|decision of the (company|firm)|program (was )?(discontinued|terminated|cancel)/i },
];
// 「安全性や効果のデータに基づく判断ではない」のような否定文は、その理由に数えない（読点か句点まで取り除く）
const NEG = /(not (based on|due to|because of|related to|driven by|a result of|the result of|for|a)|no (new |known |unexpected |further )?(safety|toxicity)|unrelated to|without (any )?(safety|efficacy)|independent of|nothing to do with|non[- ](safety|efficacy))[^.;,]*/gi;
const catOf = why => {
  if (!why || !why.trim()) return 'none';
  const w = why.replace(NEG, ' ');
  for (const c of CATS) if (c.re.test(w)) return c.key;
  return 'other';
};

const CAT_I18N = {
  safety: L('安全性の問題', 'Safety concerns', '安全性问题', '안전성 문제', 'Problemas de seguridad'),
  efficacy: L('効果なし・中間解析', 'No efficacy / interim analysis', '无效或中期分析', '효과 없음·중간 분석', 'Sin eficacia / análisis intermedio'),
  recruit: L('参加者が集まらない', 'Could not enroll enough participants', '入组不足', '참가자 부족', 'Reclutamiento insuficiente'),
  business: L('資金・経営・会社の判断', 'Funding, business or company decision', '资金、经营或公司决策', '자금·경영·회사 판단', 'Financiación, negocio o decisión de la empresa'),
  other: L('その他の理由', 'Other reasons', '其他原因', '기타 사유', 'Otros motivos'),
  none: L('理由の記入なし', 'No reason given', '未填写原因', '사유 미기재', 'Sin motivo indicado'),
};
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
  id: 'stopped-for-business',
  order: 60,
  dataVersion: 1,
  title: L('途中で打ち切られた臨床試験、止めた理由は？', 'Why Clinical Trials Get Stopped Early', '提前终止的临床试验，为什么被叫停？', '중도에 끝난 임상시험, 중단 이유는?', '¿Por qué se detienen antes los ensayos clínicos?'),
  tagline: L(
    '米国で行われた薬などの臨床試験のうち、途中で打ち切られたものの「止めた理由」を、安全性・効果なし・参加者不足・会社や資金の都合に分けて、実施した企業・大学ごとに並べる。',
    'For US clinical trials that were stopped early, the stated reason — safety, no efficacy, too few participants, or funding and business decisions — ranked by the company or university in charge.',
    '在美国进行的药物等临床试验中，提前终止的试验被叫停的理由——安全性、无效、入组不足、资金或公司决策——按负责的企业和大学排名。',
    '미국에서 진행된 약 등의 임상시험 중 도중에 끝난 시험의 중단 이유를 안전성·효과 없음·참가자 부족·회사나 자금 사정으로 나눠 책임 기업·대학별로 줄 세웠습니다.',
    'En los ensayos clínicos de EE. UU. detenidos antes de tiempo, el motivo declarado —seguridad, falta de eficacia, pocos participantes o decisiones de financiación y negocio— por empresa o universidad responsable.'),
  sources: [
    { name: 'ClinicalTrials.gov API v2 (U.S. National Library of Medicine)', url: 'https://clinicaltrials.gov/data-api/api' },
  ],
  method: L(
    `ClinicalTrials.gov に登録された介入試験のうち、第2〜4相で、米国内に実施施設があり、状態が「打ち切り（TERMINATED）」で、主要な評価の完了日が${LAG + YEARS}年前から${LAG}年前までのものを数えた。止めた理由は登録者が自由に書く欄（Why Stopped）の英文で、ここに含まれる言葉から機械的に分類した（上から順に最初に当てはまったもの：安全性＝safety・adverse・toxicity・death など／効果なし＝futility・efficacy・interim analysis など／参加者不足＝enroll・recruit・accrual・slow など／資金・経営＝sponsor・business・strategic・funding・portfolio・company など）。どれにも当てはまらない文面は「その他」、空欄は「理由の記入なし」。言い回しによっては分類を取りこぼし、1つの文面が複数の理由を含むこともあるため、数字は目安として見てほしい。実施責任者（lead sponsor）の名前は登録のとおりで、親会社・子会社はまとめていない。中止試験が${MIN_TRIALS}件未満の実施者は順位から除く。`,
    `We count interventional Phase 2–4 trials on ClinicalTrials.gov with at least one US site, status “Terminated”, and a primary completion date between ${LAG + YEARS} and ${LAG} years ago. The reason is the free-text “Why Stopped” field written by the registrant; we classify it mechanically by the words it contains, taking the first match in this order: safety (safety, adverse, toxicity, death…), efficacy (futility, efficacy, interim analysis…), enrollment (enroll, recruit, accrual, slow…), funding/business (sponsor, business, strategic, funding, portfolio, company…). Text matching none is “other”; an empty field is “no reason given”. Wording can slip through and one text can contain several reasons, so read the numbers as approximate. Lead sponsor names are as registered; parent companies and subsidiaries are not merged. Sponsors with fewer than ${MIN_TRIALS} terminated trials are excluded.`,
    `统计 ClinicalTrials.gov 上登记的第2–4期干预性试验，条件为在美国至少有一个试验点、状态为“已终止（TERMINATED）”、主要完成日期在${LAG + YEARS}年前至${LAG}年前之间。终止原因取自登记者自由填写的英文栏（Why Stopped），按其中的词语机械分类，取以下顺序中第一个匹配项：安全性（safety、adverse、toxicity、death 等）、无效（futility、efficacy、interim analysis 等）、入组不足（enroll、recruit、accrual、slow 等）、资金或经营（sponsor、business、strategic、funding、portfolio、company 等）。都不匹配的归为“其他”，空白为“未填写原因”。因措辞不同可能漏分，一段文字也可能包含多个原因，请将数字视为大致参考。申办方名称按登记原样，未合并母公司与子公司。终止试验少于${MIN_TRIALS}项的申办方不参与排名。`,
    `ClinicalTrials.gov에 등록된 2~4상 중재 시험 중 미국 내 시험 기관이 있고, 상태가 '중단(TERMINATED)'이며, 주요 평가 완료일이 ${LAG + YEARS}년 전~${LAG}년 전인 것을 셌습니다. 중단 이유는 등록자가 자유롭게 쓰는 영문란(Why Stopped)이며, 담긴 단어로 기계적으로 분류했습니다(위에서부터 처음 맞는 것): 안전성(safety, adverse, toxicity, death 등), 효과 없음(futility, efficacy, interim analysis 등), 참가자 부족(enroll, recruit, accrual, slow 등), 자금·경영(sponsor, business, strategic, funding, portfolio, company 등). 어디에도 맞지 않으면 '기타', 빈칸은 '사유 미기재'입니다. 표현에 따라 분류가 빠지거나 한 문장에 여러 이유가 섞일 수 있어 숫자는 참고용입니다. 책임 기관(lead sponsor) 이름은 등록 그대로이며 모회사·자회사는 합치지 않았습니다. 중단 시험이 ${MIN_TRIALS}건 미만인 기관은 순위에서 제외합니다.`,
    `Contamos los ensayos intervencionales de fase 2–4 de ClinicalTrials.gov con al menos un centro en EE. UU., estado «Terminado (TERMINATED)» y fecha de finalización primaria de hace entre ${LAG + YEARS} y ${LAG} años. El motivo es el campo de texto libre «Why Stopped» que escribe el registrante; lo clasificamos mecánicamente por las palabras que contiene, con la primera coincidencia en este orden: seguridad (safety, adverse, toxicity, death…), eficacia (futility, efficacy, interim analysis…), reclutamiento (enroll, recruit, accrual, slow…), financiación o negocio (sponsor, business, strategic, funding, portfolio, company…). Lo que no coincide es «otros» y el campo vacío es «sin motivo indicado». Según la redacción puede haber omisiones y un texto puede contener varios motivos, así que las cifras son aproximadas. Los nombres de los patrocinadores son los registrados; no se agrupan matrices y filiales. Se excluyen los patrocinadores con menos de ${MIN_TRIALS} ensayos terminados.`),
};

export async function collect() {
  const end = new Date(); end.setUTCFullYear(end.getUTCFullYear() - LAG);
  const start = new Date(end); start.setUTCFullYear(start.getUTCFullYear() - YEARS);
  const adv = `AREA[StudyType]INTERVENTIONAL AND AREA[PrimaryCompletionDate]RANGE[${ymd(start)},${ymd(end)}] AND (AREA[Phase]PHASE2 OR AREA[Phase]PHASE3 OR AREA[Phase]PHASE4) AND AREA[LocationCountry]"United States"`;
  const sponsors = {}, classes = {}, years = {}, cats = {};
  const bump = (o, k, extra) => (o[k] ||= { n: 0, c: {}, ...extra });
  let token = null, pages = 0, total = 0;
  do {
    const q = new URLSearchParams({
      'filter.overallStatus': 'TERMINATED', 'filter.advanced': adv, pageSize: '1000', countTotal: 'true',
      fields: 'NCTId,LeadSponsorName,LeadSponsorClass,WhyStopped,PrimaryCompletionDate',
    });
    if (token) q.set('pageToken', token);
    const j = await getJSON(`${API}?${q}`);
    if (j.totalCount != null) total = j.totalCount;
    for (const s of j.studies || []) {
      const p = s.protocolSection || {};
      const name = p.sponsorCollaboratorsModule?.leadSponsor?.name || '(unknown)';
      const cls = p.sponsorCollaboratorsModule?.leadSponsor?.class || 'UNKNOWN';
      const cat = catOf(p.statusModule?.whyStopped);
      const yr = (p.statusModule?.primaryCompletionDateStruct?.date || '').slice(0, 4);
      for (const o of [bump(sponsors, name, { cls }), bump(classes, cls), yr ? bump(years, yr) : null]) {
        if (!o) continue;
        o.n++; o.c[cat] = (o.c[cat] || 0) + 1;
      }
      cats[cat] = (cats[cat] || 0) + 1;
    }
    token = j.nextPageToken || null;
    pages++;
    log('terminated trials page', pages, Object.keys(sponsors).length);
    await sleep(300);
  } while (token && pages < 30);
  return { from: ymd(start), to: ymd(end), total, sponsors, classes, years, cats };
}

export function build(raw) {
  const pct = (a, b) => (b ? round(a / b * 100, 1) : null);
  const row = (key, o, extra) => ({
    key, ...extra, n: o.n,
    business: pct(o.c.business || 0, o.n), safety: pct(o.c.safety || 0, o.n), efficacy: pct(o.c.efficacy || 0, o.n),
    recruit: pct(o.c.recruit || 0, o.n), none: pct(o.c.none || 0, o.n),
  });
  const n = Object.values(raw.cats).reduce((a, b) => a + b, 0);
  const share = k => pct(raw.cats[k] || 0, n);
  const sp = Object.entries(raw.sponsors).filter(([, o]) => o.n >= MIN_TRIALS)
    .map(([name, o]) => row(name, o, { name, cls: CLASS_I18N[o.cls] || CLASS_I18N.UNKNOWN, isInd: o.cls === 'INDUSTRY', ...(isJP(name) ? { country: 'JP' } : {}) }));
  const bizAll = share('business');

  const cName = { key: 'name', type: 'text', label: L('実施者（lead sponsor）', 'Lead sponsor', '申办方', '책임 기관', 'Patrocinador') };
  const cCls = { key: 'cls', type: 'i18n', label: L('種類', 'Type', '类型', '유형', 'Tipo') };
  const cN = { key: 'n', type: 'num', noOutlier: true, label: L('打ち切られた試験', 'Terminated trials', '终止的试验', '중단된 시험', 'Ensayos terminados') };
  const cBiz = { key: 'business', type: 'pct', bar: true, label: L('資金・経営の都合', 'Funding / business', '资金或经营', '자금·경영', 'Financiación / negocio') };
  const cSaf = { key: 'safety', type: 'pct', bar: true, label: L('安全性', 'Safety', '安全性', '안전성', 'Seguridad') };
  const cEff = { key: 'efficacy', type: 'pct', bar: true, label: L('効果なし', 'No efficacy', '无效', '효과 없음', 'Sin eficacia') };
  const cRec = { key: 'recruit', type: 'pct', bar: true, label: L('参加者不足', 'Few participants', '入组不足', '참가자 부족', 'Pocos participantes') };
  const cNone = { key: 'none', type: 'pct', bar: true, label: L('理由の記入なし', 'No reason given', '未填写原因', '사유 미기재', 'Sin motivo') };
  const cGroup = { key: 'group', type: 'i18n', label: L('区分', 'Group', '分类', '구분', 'Grupo') };
  const cYear = { key: 'year', type: 'text', label: L('主要な評価の完了年', 'Primary completion year', '主要完成年份', '주요 평가 완료 연도', 'Año de finalización primaria') };
  const spCols = [cName, cCls, cN, cBiz, cSaf, cEff, cRec, cNone];
  const ov = L(`全体では、資金・経営の都合が${bizAll}%。`, `Overall, funding or business reasons account for ${bizAll}%.`, `整体中，资金或经营原因占 ${bizAll}%。`, `전체로는 자금·경영 사정이 ${bizAll}%.`, `En conjunto, los motivos de financiación o negocio suman el ${bizAll}%.`);
  const d = (a, b) => Object.fromEntries(Object.keys(a).map(k => [k, a[k] + ' ' + b[k]]));
  const reasonRows = Object.keys(CAT_I18N).filter(k => raw.cats[k]).map(k => ({ key: k, group: CAT_I18N[k], n: raw.cats[k], share: share(k) }));

  const views = [
    { id: 'industry', title: L('企業：資金・経営の都合で止めた割合', 'Companies: share stopped for funding or business', '企业：因资金或经营原因终止的比例', '기업: 자금·경영 사정으로 중단한 비율', 'Empresas: proporción detenida por financiación o negocio'),
      desc: d(L(`打ち切られた試験のうち、止めた理由が資金・経営の都合に分類されたものの割合（企業、中止試験${MIN_TRIALS}件以上）。`, `Share of terminated trials whose reason was classified as funding or business (companies with ${MIN_TRIALS}+ terminated trials).`, `终止的试验中，原因被归为资金或经营的比例（企业，终止试验${MIN_TRIALS}项以上）。`, `중단된 시험 중 이유가 자금·경영 사정으로 분류된 비율(기업, 중단 시험 ${MIN_TRIALS}건 이상).`, `Proporción de ensayos terminados cuyo motivo se clasificó como financiación o negocio (empresas con ${MIN_TRIALS}+ ensayos terminados).`), ov),
      columns: spCols, rows: sp.filter(r => r.isInd), sort: { key: 'business', dir: -1 }, highlight: 'JP' },
    { id: 'academic', title: L('大学・病院・公的機関：資金・経営の都合で止めた割合', 'Universities, hospitals and public bodies: share stopped for funding or business', '大学、医院和公共机构：因资金或经营原因终止的比例', '대학·병원·공공기관: 자금·경영 사정으로 중단한 비율', 'Universidades, hospitales y organismos públicos: proporción detenida por financiación o negocio'),
      desc: d(L(`企業以外の実施者（中止試験${MIN_TRIALS}件以上）。`, `Non-industry sponsors with ${MIN_TRIALS}+ terminated trials.`, `非企业申办方（终止试验${MIN_TRIALS}项以上）。`, `기업이 아닌 책임 기관(중단 시험 ${MIN_TRIALS}건 이상).`, `Patrocinadores no industriales con ${MIN_TRIALS}+ ensayos terminados.`), ov),
      columns: spCols, rows: sp.filter(r => !r.isInd).map(r => ({ ...r })), minRows: 5, sort: { key: 'business', dir: -1 } },
    { id: 'reasons', title: L('止めた理由の内訳', 'Reasons for stopping', '终止原因构成', '중단 이유의 내역', 'Motivos de la detención'),
      desc: L('打ち切られた試験すべてを、理由欄の文面から分けた内訳。', 'All terminated trials, split by what the reason field says.', '全部终止试验按原因栏文字分类后的构成。', '중단된 모든 시험을 이유란 문장에 따라 나눈 내역.', 'Todos los ensayos terminados, según lo que dice el campo de motivo.'),
      columns: [cGroup, cN, { key: 'share', type: 'pct', bar: true, label: L('割合', 'Share', '比例', '비율', 'Proporción') }], minRows: 4, rows: reasonRows, sort: { key: 'share', dir: -1 } },
    { id: 'by-type', title: L('実施者の種類別', 'By type of sponsor', '按申办方类型', '책임 기관 유형별', 'Por tipo de patrocinador'),
      desc: L('企業・大学・政府機関などで、止める理由はどう違うか。', 'How reasons for stopping differ between companies, universities and government bodies.', '企业、大学和政府机构终止试验的原因有何不同。', '기업·대학·정부기관 등에서 중단 이유가 어떻게 다른가.', 'Cómo difieren los motivos de detención entre empresas, universidades y organismos públicos.'),
      columns: [cGroup, cN, cBiz, cSaf, cEff, cRec, cNone], minRows: 3,
      rows: Object.entries(raw.classes).filter(([, o]) => o.n >= MIN_TRIALS).map(([k, o]) => row(k, o, { group: CLASS_I18N[k] || CLASS_I18N.UNKNOWN })), sort: { key: 'business', dir: -1 } },
    { id: 'by-year', title: L('完了した年別', 'By year of completion', '按完成年份', '완료 연도별', 'Por año de finalización'),
      desc: L('年ごとに、止める理由は変わってきたか。', 'Have reasons for stopping changed over the years?', '终止原因是否逐年变化？', '해마다 중단 이유가 달라졌는가.', '¿Han cambiado los motivos con los años?'),
      columns: [cYear, cN, cBiz, cSaf, cEff, cRec, cNone], minRows: 4,
      rows: Object.entries(raw.years).filter(([, o]) => o.n >= 100).map(([y, o]) => row(y, o, { year: y })), sort: { key: 'year', dir: 1 } },
  ];
  for (const v of views) for (const r of v.rows) delete r.isInd;
  return {
    period: L(`主要な評価の完了日 ${raw.from}〜${raw.to}`, `Primary completion ${raw.from} to ${raw.to}`, `主要完成日期 ${raw.from}至${raw.to}`, `주요 평가 완료일 ${raw.from}~${raw.to}`, `Finalización primaria del ${raw.from} al ${raw.to}`),
    stats: { trials: n, total: raw.total, business: bizAll, safety: share('safety'), efficacy: share('efficacy'), recruit: share('recruit'), none: share('none'), other: share('other'), sponsors: sp.length },
    views,
  };
}

export function selfCheck(out, add) {
  const s = out.stats;
  if (!(s.trials > 1500)) add('error', `打ち切られた試験が ${s.trials} 件しかない。絞り込みの不具合を疑う`);
  if (s.total && Math.abs(s.total - s.trials) > s.total * 0.02) add('error', `APIの総数 ${s.total} と集めた件数 ${s.trials} が合わない（ページ送りの途中で止まった疑い）`);
  if (!(s.business > 2 && s.business < 60)) add('error', `資金・経営の割合 ${s.business}% はありえない値`);
  if (s.recruit < 5) add('error', `参加者不足が ${s.recruit}% しかない。分類の不具合を疑う`);
  if (s.other > 45) add('warn', `「その他」が ${s.other}% と多い。分類の言葉を見直す`);
  const ind = out.views.find(v => v.id === 'industry');
  if (ind.rows.length < 8) add('error', `企業の行が ${ind.rows.length} 行しかない`);
}

const sortBy = v => [...v.rows].sort((a, b) => (a[v.sort.key] - b[v.sort.key]) * v.sort.dir || String(a.key).localeCompare(String(b.key)));
export function headlines(out) {
  const v = Object.fromEntries(out.views.map(x => [x.id, x]));
  const s = out.stats;
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  h.ja.push(`米国で途中で打ち切られた臨床試験${s.trials.toLocaleString('en-US')}件のうち、止めた理由が資金・経営の都合なのは${s.business}%、安全性は${s.safety}%、効果なしは${s.efficacy}%、参加者不足は${s.recruit}%。`);
  h.en.push(`Of ${s.trials.toLocaleString('en-US')} US clinical trials stopped early, ${s.business}% cite funding or business reasons, ${s.safety}% safety, ${s.efficacy}% lack of efficacy and ${s.recruit}% too few participants.`);
  h.zh.push(`在美国提前终止的${s.trials.toLocaleString('en-US')}项临床试验中，因资金或经营原因的占${s.business}%，安全性${s.safety}%，无效${s.efficacy}%，入组不足${s.recruit}%。`);
  h.ko.push(`미국에서 중도에 끝난 임상시험 ${s.trials.toLocaleString('en-US')}건 중 자금·경영 사정 ${s.business}%, 안전성 ${s.safety}%, 효과 없음 ${s.efficacy}%, 참가자 부족 ${s.recruit}%.`);
  h.es.push(`De ${s.trials.toLocaleString('en-US')} ensayos de EE. UU. detenidos antes de tiempo, ${s.business}% citan financiación o negocio, ${s.safety}% seguridad, ${s.efficacy}% falta de eficacia y ${s.recruit}% pocos participantes.`);
  h.ja.push(`止めた理由の欄が空のままの試験が${s.none}%ある。`);
  h.en.push(`${s.none}% of stopped trials left the reason field empty.`);
  h.zh.push(`${s.none}%的终止试验没有填写原因。`);
  h.ko.push(`중단 시험의 ${s.none}%는 이유란이 비어 있다.`);
  h.es.push(`El ${s.none}% de los ensayos detenidos dejó vacío el campo de motivo.`);
  const co = sortBy(v.industry)[0];
  if (co) {
    h.ja.push(`企業で資金・経営の都合で止めた割合が最も高いのは ${co.name}（中止${co.n}件中${co.business}%）。`);
    h.en.push(`Highest share stopped for funding or business among companies: ${co.name} (${co.business}% of ${co.n} terminated).`);
    h.zh.push(`企业中因资金或经营原因终止比例最高：${co.name}（${co.n}项终止试验中${co.business}%）。`);
    h.ko.push(`기업 중 자금·경영 사정으로 중단한 비율 1위: ${co.name}(중단 ${co.n}건 중 ${co.business}%).`);
    h.es.push(`Mayor proporción detenida por financiación o negocio entre empresas: ${co.name} (${co.business}% de ${co.n} terminados).`);
  }
  const t = v['by-type'].rows, ind = t.find(r => r.key === 'INDUSTRY'), oth = t.find(r => r.key === 'OTHER');
  if (ind && oth) {
    h.ja.push(`止めた理由が資金・経営の都合なのは、企業で${ind.business}%、大学・病院などで${oth.business}%。`);
    h.en.push(`Stopped for funding or business: ${ind.business}% for companies, ${oth.business}% for universities and hospitals.`);
    h.zh.push(`因资金或经营原因终止：企业${ind.business}%，大学和医院等${oth.business}%。`);
    h.ko.push(`자금·경영 사정으로 중단: 기업 ${ind.business}%, 대학·병원 등 ${oth.business}%.`);
    h.es.push(`Detenidos por financiación o negocio: ${ind.business}% en empresas y ${oth.business}% en universidades y hospitales.`);
  }
  return h;
}

// 手元テスト用の模擬データ
export async function mock() {
  const r = (a, b) => Math.floor(a + Math.random() * (b - a));
  const keys = ['safety', 'efficacy', 'recruit', 'business', 'other', 'none'];
  const mk = N => { const c = {}; let left = N; keys.forEach((k, i) => { const v = i === keys.length - 1 ? left : r(0, Math.floor(left * 0.5)); c[k] = v; left -= v; }); return c; };
  const sponsors = {}, classes = {}, years = {}, cats = {};
  const add = (o, k, N, extra) => { const c = mk(N); (o[k] ||= { n: 0, c: {}, ...extra }); o[k].n += N; for (const [a, b] of Object.entries(c)) { o[k].c[a] = (o[k].c[a] || 0) + b; } return c; };
  const names = ['Pfizer', 'Takeda', 'Novartis', 'Eisai Inc.', 'Merck Sharp & Dohme LLC', 'AstraZeneca', 'Amgen', 'Gilead Sciences', 'Eli Lilly and Company', 'Sanofi', 'Bayer', 'AbbVie', 'Mayo Clinic', 'Stanford University', 'Yale University', 'Duke University', 'National Cancer Institute (NCI)'];
  names.forEach((n, i) => { const cls = i < 12 ? 'INDUSTRY' : i === 16 ? 'NIH' : 'OTHER'; const N = r(12, 120); const c = add(sponsors, n, N, { cls }); add(classes, cls, N, {}); for (const [a, b] of Object.entries(c)) cats[a] = (cats[a] || 0) + b; });
  for (let i = 0; i < 400; i++) { const N = r(1, 12), cls = i % 2 ? 'INDUSTRY' : 'OTHER'; const c = add(sponsors, 'Small ' + i, N, { cls }); add(classes, cls, N, {}); for (const [a, b] of Object.entries(c)) cats[a] = (cats[a] || 0) + b; }
  for (let y = 2016; y <= 2023; y++) add(years, String(y), r(300, 700), {});
  const total = Object.values(cats).reduce((a, b) => a + b, 0);
  return { from: '2016-12-16', to: '2024-12-16', total, sponsors, classes, years, cats };
}
