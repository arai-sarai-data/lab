// サイト：試験は終わった、結果はどこへ？（ClinicalTrials.gov の結果登録 × 登録簿に結びついた PubMed 論文、キー不要）
import { getJSON, round, ymd, log, sleep } from '../lib.mjs';

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });
const API = 'https://clinicaltrials.gov/api/v2/studies';
const MIN_SPONSOR = 20;  // 実施者の順位に入れる最低の試験数
const MIN_COUNTRY = 30;  // 国の順位に入れる最低の試験数
const YEARS = 5, LAG = 2; // 主要な評価の完了日が (LAG+YEARS) 年前〜LAG 年前の試験

// 論文の判定：試験計画・設計の論文は結果ではないので除く
const PROTO = /\bprotocol\b|study design|rationale and design|design and rationale|statistical analysis plan/i;
// 引用文（例 "... J Clin Med. 2025 Apr 22;14(9):2871."）から出版年を取る
export function citeYear(c) {
  const m = String(c || '').match(/\.\s((?:19|20)\d{2})(?:\s[A-Z][a-z]{2}(?:-[A-Z][a-z]{2})?)?(?:\s\d{1,2})?[;:.]/);
  return m ? Number(m[1]) : null;
}
export function hasPaper(refs, pcYear) {
  for (const r of refs || []) {
    if (r.type !== 'RESULT' && r.type !== 'DERIVED') continue;
    const c = r.citation || '';
    if (PROTO.test(c)) continue;
    const y = citeYear(c);
    if (y == null) { if (r.type === 'DERIVED') return true; continue; }  // PubMed から自動で結びついたものは論文とみなす
    if (pcYear && y < pcYear) continue;  // 完了より前の年の論文は結果ではない
    return true;
  }
  return false;
}

// ClinicalTrials.gov の国名 → ISO2（Intl の英語名で引き、合わないものは別名表）
const ALIAS = { 'burma': 'MM', 'myanmar': 'MM', 'democratic republic of the congo': 'CD', 'congo, the democratic republic of the': 'CD', 'republic of the congo': 'CG', 'congo': 'CG', 'hong kong': 'HK', 'macau': 'MO', 'macao': 'MO', 'the gambia': 'GM', 'gambia': 'GM', 'turkey (turkiye)': 'TR', 'turkey': 'TR', 'turkiye': 'TR', 'korea, republic of': 'KR', 'russian federation': 'RU', 'iran, islamic republic of': 'IR', 'viet nam': 'VN', 'czech republic': 'CZ', 'swaziland': 'SZ', 'palestinian territories': 'PS', 'palestinian territory, occupied': 'PS', 'taiwan': 'TW', 'reunion': 'RE', "cote d'ivoire": 'CI', 'laos': 'LA', 'syria': 'SY', 'kosovo': 'XK', 'united states minor outlying islands': 'UM' };
const norm = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’`]/g, "'").replace(/&/g, ' and ').replace(/\bst\.\s/g, 'saint ').replace(/\s+/g, ' ').trim();
let NAME2ISO = null;
export function iso2(name) {
  if (!NAME2ISO) {
    NAME2ISO = {};
    try {
      const dn = new Intl.DisplayNames(['en'], { type: 'region' });
      for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
        const c = String.fromCharCode(a, b);
        try { const n = dn.of(c); if (n && n !== c) NAME2ISO[norm(n)] = c; } catch { /* 無い記号 */ }
      }
    } catch { /* Intl なし */ }
  }
  const k = norm(name);
  return ALIAS[k] || NAME2ISO[k] || null;
}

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
const PHASE_I18N = {
  'PHASE1/PHASE2': L('第1/2相', 'Phase 1/2', '1/2期', '1/2상', 'Fase 1/2'),
  'PHASE2': L('第2相', 'Phase 2', '2期', '2상', 'Fase 2'),
  'PHASE2/PHASE3': L('第2/3相', 'Phase 2/3', '2/3期', '2/3상', 'Fase 2/3'),
  'PHASE3': L('第3相', 'Phase 3', '3期', '3상', 'Fase 3'),
  'PHASE4': L('第4相（承認後）', 'Phase 4 (post-approval)', '4期（上市后）', '4상(승인 후)', 'Fase 4 (posautorización)'),
};

export const meta = {
  id: 'trial-results-vs-papers',
  order: 35,
  dataVersion: 1,
  title: L('試験は終わった、結果はどこへ？', 'The Trial Ended. Where Are the Results?', '试验结束了，结果在哪里？', '시험은 끝났다, 결과는 어디에?', 'El ensayo terminó. ¿Dónde están los resultados?'),
  tagline: L(
    '世界の臨床試験の登録簿 ClinicalTrials.gov で「完了」になった試験のうち、登録簿にも、登録簿に結びついた論文にも結果が見当たらない割合を、国・実施者ごとに並べる。',
    'Of the trials marked “completed” on ClinicalTrials.gov, the share with no results either on the registry or in any paper linked to it — ranked by country and by sponsor.',
    '在 ClinicalTrials.gov 上标记为“已完成”的试验中，登记库和与之关联的论文里都找不到结果的比例，按国家和申办方排名。',
    'ClinicalTrials.gov에서 ‘완료’된 임상시험 중 등록부에도, 등록부에 연결된 논문에도 결과가 보이지 않는 비율을 나라·책임 기관별로 줄 세웠습니다.',
    'De los ensayos marcados como «completados» en ClinicalTrials.gov, la proporción sin resultados ni en el registro ni en ningún artículo vinculado, por país y patrocinador.'),
  sources: [
    { name: 'ClinicalTrials.gov API v2 (U.S. National Library of Medicine)', url: 'https://clinicaltrials.gov/data-api/api' },
    { name: 'PubMed (linked via ClinicalTrials.gov references)', url: 'https://pubmed.ncbi.nlm.nih.gov/' },
  ],
  method: L(
    `ClinicalTrials.gov に登録された第2〜4相（第1/2相を含む）の介入試験で、状態が「完了」、主要な評価の完了日が${LAG + YEARS}年前から${LAG}年前までのものを数えた（国の制限なし）。「登録簿に結果あり」は ClinicalTrials.gov に結果が載っているもの。「論文あり」は、登録簿の文献欄に結果（RESULT）として書かれたか、PubMed の論文に試験番号（NCT番号）が書かれていて自動で結びついた（DERIVED）論文のうち、試験計画・設計の論文を除き、出版年が完了の年以降のものが1本でもあるもの。「どこにも見当たらない」はその両方が無い試験。試験番号を書いていない論文、PubMed に無い論文、ほかの国の登録簿（EU の CTIS、日本の jRCT など）の結果は数えられないため、実際に未公表の割合はこれより低い場合がある。米国以外の試験には ClinicalTrials.gov に結果を載せる法的義務がない場合が多い。国は実施施設がすべて1か国にある試験だけで数え、複数国の試験は「多国籍」にまとめた。国は${MIN_COUNTRY}件以上、実施者は${MIN_SPONSOR}件以上の試験があるものだけ順位に入れる。実施者名は登録のとおりで親子会社はまとめていない。`,
    `We count interventional Phase 2–4 trials (including Phase 1/2) on ClinicalTrials.gov with status “Completed” and a primary completion date between ${LAG + YEARS} and ${LAG} years ago (any country). “Results on registry” = results posted on ClinicalTrials.gov. “Paper” = at least one paper listed as a RESULT reference by the sponsor, or automatically linked from PubMed because it mentions the trial’s NCT number (DERIVED), excluding protocol/design papers and papers published before the completion year. “Nowhere to be found” = neither. Papers that do not mention the NCT number, papers outside PubMed and results on other registries (EU CTIS, Japan’s jRCT, etc.) are not counted, so the true unpublished share may be lower. Trials outside the US are often under no legal duty to post results on ClinicalTrials.gov. Countries are counted only from trials whose sites are all in one country; multi-country trials are grouped as “multinational”. Rankings include countries with ${MIN_COUNTRY}+ trials and sponsors with ${MIN_SPONSOR}+. Sponsor names are as registered; parent and subsidiary companies are not merged.`,
    `统计 ClinicalTrials.gov 上第2–4期（含1/2期）、状态为“已完成”、主要完成日期在${LAG + YEARS}年前至${LAG}年前的干预性试验（不限国家）。“登记库有结果”＝在 ClinicalTrials.gov 公布了结果。“有论文”＝至少有一篇由申办方列为结果（RESULT）的文献，或因写有试验编号（NCT号）而从 PubMed 自动关联（DERIVED）的论文，且不是试验方案或设计论文、出版年份不早于完成年份。“哪里都找不到”＝两者都没有。未写NCT号的论文、PubMed 以外的论文以及其他登记库（欧盟 CTIS、日本 jRCT 等）的结果无法计入，实际未公布比例可能更低。美国以外的试验多数没有在 ClinicalTrials.gov 公布结果的法律义务。国家仅按所有试验点都在同一国的试验统计，多国试验归为“多国”。国家需${MIN_COUNTRY}项以上、申办方需${MIN_SPONSOR}项以上才参与排名。申办方名称按登记原样，未合并母公司与子公司。`,
    `ClinicalTrials.gov에 등록된 2~4상(1/2상 포함) 중재 시험 중 상태가 ‘완료’이고 주요 평가 완료일이 ${LAG + YEARS}년 전~${LAG}년 전인 것을 셌습니다(국가 제한 없음). ‘등록부에 결과 있음’은 ClinicalTrials.gov에 결과가 올라온 것. ‘논문 있음’은 등록부 문헌란에 결과(RESULT)로 적혔거나, PubMed 논문에 시험 번호(NCT 번호)가 적혀 자동 연결된(DERIVED) 논문 중 시험 계획·설계 논문을 빼고 출판 연도가 완료 연도 이후인 것이 1편이라도 있는 것. ‘어디에도 없음’은 둘 다 없는 시험입니다. NCT 번호를 쓰지 않은 논문, PubMed에 없는 논문, 다른 나라 등록부(EU CTIS, 일본 jRCT 등)의 결과는 세지 못하므로 실제 미공개 비율은 이보다 낮을 수 있습니다. 미국 밖의 시험은 ClinicalTrials.gov에 결과를 올릴 법적 의무가 없는 경우가 많습니다. 나라는 시험 기관이 모두 한 나라에 있는 시험만으로 세고, 여러 나라 시험은 ‘다국적’으로 묶었습니다. 나라는 ${MIN_COUNTRY}건 이상, 책임 기관은 ${MIN_SPONSOR}건 이상인 것만 순위에 넣습니다. 책임 기관 이름은 등록 그대로이며 모회사·자회사는 합치지 않았습니다.`,
    `Contamos los ensayos intervencionales de fase 2–4 (incluida la 1/2) de ClinicalTrials.gov con estado «Completado» y fecha de finalización primaria de hace entre ${LAG + YEARS} y ${LAG} años (cualquier país). «Resultados en el registro» = resultados publicados en ClinicalTrials.gov. «Artículo» = al menos un artículo listado como referencia de resultados (RESULT) o vinculado automáticamente desde PubMed por mencionar el número NCT (DERIVED), sin contar protocolos o artículos de diseño ni los publicados antes del año de finalización. «En ningún sitio» = ninguna de las dos cosas. No se cuentan artículos sin el número NCT, artículos fuera de PubMed ni resultados en otros registros (CTIS de la UE, jRCT de Japón, etc.), así que la proporción real sin publicar puede ser menor. Los ensayos fuera de EE. UU. a menudo no tienen obligación legal de publicar resultados en ClinicalTrials.gov. Los países se cuentan solo con ensayos cuyos centros están todos en un país; los multinacionales se agrupan aparte. Se clasifican países con ${MIN_COUNTRY}+ ensayos y patrocinadores con ${MIN_SPONSOR}+. Los nombres de patrocinadores son los registrados; no se agrupan matrices y filiales.`),
};

const blank = () => ({ n: 0, reg: 0, pap: 0, none: 0 });
function tally(o, reg, pap) { o.n++; if (reg) o.reg++; if (pap) o.pap++; if (!reg && !pap) o.none++; }

export async function collect() {
  const end = new Date(); end.setUTCFullYear(end.getUTCFullYear() - LAG);
  const start = new Date(end); start.setUTCFullYear(start.getUTCFullYear() - YEARS);
  const adv = `AREA[StudyType]INTERVENTIONAL AND AREA[PrimaryCompletionDate]RANGE[${ymd(start)},${ymd(end)}] AND (AREA[Phase]PHASE2 OR AREA[Phase]PHASE3 OR AREA[Phase]PHASE4)`;
  const all = blank(), sponsors = {}, classes = {}, phases = {}, years = {}, countries = {}, multi = blank(), noloc = blank(), unmapped = {};
  let token = null, pages = 0, total = 0;
  do {
    const q = new URLSearchParams({
      'filter.overallStatus': 'COMPLETED', 'filter.advanced': adv, pageSize: '1000', countTotal: 'true',
      fields: 'NCTId,LeadSponsorName,LeadSponsorClass,PrimaryCompletionDate,HasResults,ReferenceType,ReferenceCitation,LocationCountry,Phase',
    });
    if (token) q.set('pageToken', token);
    const j = await getJSON(`${API}?${q}`);
    if (j.totalCount != null) total = j.totalCount;
    for (const s of j.studies || []) {
      const p = s.protocolSection || {};
      const sp = p.sponsorCollaboratorsModule?.leadSponsor || {};
      const name = sp.name || '(unknown)', cls = sp.class || 'UNKNOWN';
      const pcs = p.statusModule?.primaryCompletionDateStruct?.date || '';
      const pcy = /^\d{4}/.test(pcs) ? Number(pcs.slice(0, 4)) : null;
      const reg = !!s.hasResults;
      const pap = hasPaper(p.referencesModule?.references, pcy);
      tally(all, reg, pap);
      tally(sponsors[name] ||= { ...blank(), cls }, reg, pap);
      tally(classes[cls] ||= blank(), reg, pap);
      tally(phases[(p.designModule?.phases || []).join('/') || 'NA'] ||= blank(), reg, pap);
      if (pcy) tally(years[pcy] ||= blank(), reg, pap);
      const cs = [...new Set((p.contactsLocationsModule?.locations || []).map(l => l.country).filter(Boolean))];
      if (cs.length === 1) {
        const c = iso2(cs[0]);
        if (c) tally(countries[c] ||= blank(), reg, pap); else unmapped[cs[0]] = (unmapped[cs[0]] || 0) + 1;
      } else if (cs.length > 1) tally(multi, reg, pap); else tally(noloc, reg, pap);
    }
    token = j.nextPageToken || null;
    pages++;
    log('trials page', pages, all.n);
    await sleep(300);
  } while (token && pages < 80);
  // 試験の少ない実施者は順位に使わないので保存しない（ファイルを小さくする）
  const big = Object.fromEntries(Object.entries(sponsors).filter(([, o]) => o.n >= 5));
  return { from: ymd(start), to: ymd(end), total, all, sponsors: big, classes, phases, years, countries, multi, noloc, unmapped };
}

export function mock() {
  const r = (a, b) => Math.floor(a + Math.random() * (b - a));
  const mk = (n, regP, papP) => { const o = blank(); for (let i = 0; i < n; i++) tally(o, Math.random() < regP, Math.random() < papP); return o; };
  const sponsors = {};
  for (let i = 0; i < 160; i++) sponsors[`Sponsor ${i}`] = { ...mk(r(5, 90), Math.random(), Math.random() * 0.7), cls: i % 3 ? 'OTHER' : 'INDUSTRY' };
  sponsors['Takeda'] = { ...mk(70, 0.98, 0.5), cls: 'INDUSTRY' };
  const countries = {};
  for (const c of ['US', 'CN', 'EG', 'FR', 'KR', 'CA', 'DK', 'JP', 'GB', 'DE', 'IT', 'ES', 'TR', 'PK', 'BR', 'IN', 'TW', 'NL', 'BE', 'AU', 'MX', 'RU', 'ID', 'CH', 'SE', 'TH', 'IL', 'PL', 'IR', 'NO']) countries[c] = mk(r(30, 900), Math.random() * 0.6, Math.random() * 0.6);
  const classes = { INDUSTRY: mk(7000, 0.62, 0.46), OTHER: mk(10000, 0.36, 0.39), NIH: mk(270, 0.97, 0.5), OTHER_GOV: mk(380, 0.05, 0.3), NETWORK: mk(190, 0.46, 0.46) };
  const all = Object.values(classes).reduce((a, o) => ({ n: a.n + o.n, reg: a.reg + o.reg, pap: a.pap + o.pap, none: a.none + o.none }), blank());
  const phases = { PHASE2: mk(7000, 0.5, 0.4), PHASE3: mk(4700, 0.5, 0.55), PHASE4: mk(4000, 0.33, 0.37), 'PHASE1/PHASE2': mk(1900, 0.48, 0.37), 'PHASE2/PHASE3': mk(880, 0.33, 0.43) };
  const years = { 2019: mk(300, 0.5, 0.5), 2020: mk(3700, 0.5, 0.5), 2021: mk(3900, 0.5, 0.45), 2022: mk(3800, 0.47, 0.42), 2023: mk(3700, 0.45, 0.38), 2024: mk(3300, 0.43, 0.3) };
  return { from: '2019-12-14', to: '2024-12-14', total: all.n, all, sponsors, classes, phases, years, countries, multi: mk(3900, 0.78, 0.61), noloc: mk(60, 0.4, 0.5), unmapped: {} };
}

const pct = (a, b) => (b ? round(a / b * 100, 1) : null);
const row = (key, o, extra) => ({ key, ...extra, n: o.n, none: pct(o.none, o.n), reg: pct(o.reg, o.n), pap: pct(o.pap, o.n) });

export function build(raw) {
  const cN = { key: 'n', type: 'num', noOutlier: true, label: L('試験数', 'Trials', '试验数', '시험 수', 'Ensayos') };
  const cNone = { key: 'none', type: 'pct', bar: true, label: L('どこにも結果なし', 'No results anywhere', '无任何结果', '결과 없음', 'Sin resultados') };
  const cReg = { key: 'reg', type: 'pct', label: L('登録簿に結果あり', 'Results on registry', '登记库有结果', '등록부에 결과 있음', 'Resultados en el registro') };
  const cPap = { key: 'pap', type: 'pct', label: L('論文あり', 'Paper linked', '有关联论文', '논문 있음', 'Artículo vinculado') };
  const cCountry = { key: 'country', type: 'country', label: L('国', 'Country', '国家', '나라', 'País') };
  const cName = { key: 'name', type: 'text', label: L('実施者（lead sponsor）', 'Lead sponsor', '申办方', '책임 기관', 'Patrocinador') };
  const cGroup = { key: 'group', type: 'i18n', label: L('区分', 'Group', '分类', '구분', 'Grupo') };
  const cYear = { key: 'year', type: 'text', label: L('主要な評価の完了年', 'Primary completion year', '主要完成年份', '주요 평가 완료 연도', 'Año de finalización primaria') };
  const tail = [cNone, cN, cReg, cPap];  // スマホで一番大事な列が見えるよう名前のすぐ右に置く

  const A = raw.all, allNone = pct(A.none, A.n), allReg = pct(A.reg, A.n), allPap = pct(A.pap, A.n);
  const ctry = Object.entries(raw.countries).filter(([, o]) => o.n >= MIN_COUNTRY).map(([c, o]) => row(c, o, { country: c }));
  const sp = Object.entries(raw.sponsors).filter(([, o]) => o.n >= MIN_SPONSOR).map(([name, o]) => row(name, o, { name, ind: o.cls === 'INDUSTRY' }));
  const multiNone = pct(raw.multi.none, raw.multi.n);
  const ty = Object.entries(raw.classes).filter(([, o]) => o.n >= 50).map(([k, o]) => row(k, o, { group: CLASS_I18N[k] || CLASS_I18N.UNKNOWN }));
  ty.push(row('MULTI', raw.multi, { group: L('（参考）多国籍の試験', '(Ref.) Multinational trials', '（参考）多国试验', '(참고) 다국적 시험', '(Ref.) Ensayos multinacionales') }));
  const ph = Object.entries(raw.phases).filter(([k, o]) => PHASE_I18N[k] && o.n >= 50).map(([k, o]) => row(k, o, { group: PHASE_I18N[k] }));
  const yr = Object.entries(raw.years).filter(([, o]) => o.n >= 100).map(([y, o]) => row(y, o, { year: y }));

  const views = [
    { id: 'countries', title: L('国別：結果がどこにも見当たらない割合', 'By country: share with no results anywhere', '按国家：哪里都找不到结果的比例', '나라별: 결과가 어디에도 없는 비율', 'Por país: proporción sin resultados en ningún sitio'),
      desc: L(`実施施設がすべて1か国にある試験（${MIN_COUNTRY}件以上）。全体では ${allNone}%、多国籍の試験では ${multiNone}%。米国以外は ClinicalTrials.gov への結果登録の義務がない場合が多く、自国の登録簿だけに結果を載せていることもある。`, `Trials with all sites in one country (${MIN_COUNTRY}+ trials). Overall: ${allNone}%; multinational trials: ${multiNone}%. Outside the US there is often no duty to post results on ClinicalTrials.gov, and results may be on a national registry only.`, `所有试验点都在同一国家的试验（${MIN_COUNTRY}项以上）。整体为 ${allNone}%，多国试验为 ${multiNone}%。美国以外多无在 ClinicalTrials.gov 公布结果的义务，结果可能只在本国登记库。`, `시험 기관이 모두 한 나라에 있는 시험(${MIN_COUNTRY}건 이상). 전체 ${allNone}%, 다국적 시험 ${multiNone}%. 미국 밖은 ClinicalTrials.gov 결과 등록 의무가 없는 경우가 많고 자국 등록부에만 올렸을 수도 있습니다.`, `Ensayos con todos los centros en un país (${MIN_COUNTRY}+ ensayos). Total: ${allNone}%; multinacionales: ${multiNone}%. Fuera de EE. UU. a menudo no hay obligación de publicar en ClinicalTrials.gov y los resultados pueden estar solo en un registro nacional.`),
      columns: [cCountry, ...tail], rows: ctry, sort: { key: 'none', dir: -1 }, highlight: 'JP' },
    { id: 'industry', title: L('企業：結果がどこにも見当たらない割合', 'Companies: share with no results anywhere', '企业：哪里都找不到结果的比例', '기업: 결과가 어디에도 없는 비율', 'Empresas: proporción sin resultados en ningún sitio'),
      desc: L(`試験${MIN_SPONSOR}件以上の企業。`, `Companies with ${MIN_SPONSOR}+ trials.`, `${MIN_SPONSOR}项以上试验的企业。`, `시험 ${MIN_SPONSOR}건 이상 기업.`, `Empresas con ${MIN_SPONSOR}+ ensayos.`),
      columns: [cName, ...tail], rows: sp.filter(r => r.ind), sort: { key: 'none', dir: -1 } },
    { id: 'academic', title: L('大学・病院・公的機関：結果がどこにも見当たらない割合', 'Universities, hospitals and public bodies: no results anywhere', '大学、医院和公共机构：哪里都找不到结果的比例', '대학·병원·공공기관: 결과가 어디에도 없는 비율', 'Universidades, hospitales y organismos públicos: sin resultados en ningún sitio'),
      desc: L(`企業以外で試験${MIN_SPONSOR}件以上の実施者。`, `Non-industry sponsors with ${MIN_SPONSOR}+ trials.`, `${MIN_SPONSOR}项以上试验的非企业申办方。`, `기업이 아닌 시험 ${MIN_SPONSOR}건 이상 기관.`, `Patrocinadores no industriales con ${MIN_SPONSOR}+ ensayos.`),
      columns: [cName, ...tail], rows: sp.filter(r => !r.ind), sort: { key: 'none', dir: -1 } },
    { id: 'by-type', title: L('実施者の種類別', 'By type of sponsor', '按申办方类型', '책임 기관 유형별', 'Por tipo de patrocinador'),
      desc: L('登録簿と論文のどちらで結果を出しているかは、実施者の種類で大きく違う。', 'Where results end up — registry or journal — differs sharply by type of sponsor.', '结果发布在登记库还是论文，因申办方类型差别很大。', '결과를 등록부와 논문 중 어디에 내는지는 기관 유형에 따라 크게 다릅니다.', 'Dónde acaban los resultados —registro o revista— varía mucho según el tipo de patrocinador.'),
      columns: [cGroup, ...tail], rows: ty, sort: { key: 'none', dir: -1 }, minRows: 4 },
    { id: 'by-phase', title: L('試験の段階別', 'By trial phase', '按试验分期', '시험 단계별', 'Por fase del ensayo'),
      desc: L('承認後の第4相は、結果が見当たらない割合が高いか。', 'Are post-approval Phase 4 trials less likely to report?', '上市后的4期试验是否更少公布结果？', '승인 후 4상은 결과가 없는 비율이 높은가.', '¿Publican menos los ensayos de fase 4 posautorización?'),
      columns: [cGroup, ...tail], rows: ph, sort: { key: 'none', dir: -1 }, minRows: 4 },
    { id: 'by-year', title: L('完了した年別', 'By year of completion', '按完成年份', '완료 연도별', 'Por año de finalización'),
      desc: L('新しい試験ほど論文が出るまでの時間が短いので、論文の割合は低く出やすい。', 'Recent trials have had less time to publish, so their paper share tends to be lower.', '越新的试验发表论文的时间越短，论文比例往往偏低。', '최근 시험일수록 논문이 나올 시간이 짧아 논문 비율이 낮게 나오기 쉽습니다.', 'Los ensayos recientes han tenido menos tiempo para publicar, así que su proporción de artículos suele ser menor.'),
      columns: [cYear, ...tail], rows: yr, sort: { key: 'year', dir: 1 }, minRows: 4 },
  ];
  for (const v of views) for (const r of v.rows) delete r.ind;
  return {
    period: L(`主要な評価の完了日 ${raw.from}〜${raw.to}`, `Primary completion ${raw.from} to ${raw.to}`, `主要完成日期 ${raw.from}至${raw.to}`, `주요 평가 완료일 ${raw.from}~${raw.to}`, `Finalización primaria del ${raw.from} al ${raw.to}`),
    stats: { trials: A.n, total: raw.total, allNone, allReg, allPap, multiNone, countries: ctry.length, sponsors: sp.length, unmapped: Object.keys(raw.unmapped || {}).length },
    views,
  };
}

export function selfCheck(out, add) {
  const s = out.stats;
  if (!(s.trials > 8000)) add('error', `試験が ${s.trials} 件しかない。絞り込みの不具合を疑う`);
  if (s.total && Math.abs(s.total - s.trials) > s.total * 0.02) add('error', `APIの総数 ${s.total} と集めた件数 ${s.trials} が合わない（ページ送りの途中で止まった疑い）`);
  if (!(s.allNone > 3 && s.allNone < 80)) add('error', `どこにも見当たらない割合 ${s.allNone}% はありえない値`);
  if (!(s.allPap > 10 && s.allPap < 90)) add('error', `論文ありの割合 ${s.allPap}% はありえない値（引用文の年の読み取りが壊れた疑い）`);
  if (s.unmapped > 5) add('warn', `国名を国コードに直せなかった国が ${s.unmapped} 個`);
  const us = out.views.find(v => v.id === 'countries').rows.find(r => r.key === 'US');
  if (!us) add('error', '国別に米国が無い（国名の変換が壊れた疑い）');
}

const top = v => [...v.rows].filter(r => r[v.sort.key] != null).sort((a, b) => (b[v.sort.key] - a[v.sort.key]) * -v.sort.dir || String(a.key).localeCompare(String(b.key)));
export function headlines(out, cname) {
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  const s = out.stats;
  h.ja.push(`ClinicalTrials.gov で完了した臨床試験 ${s.trials.toLocaleString('en')} 件のうち ${s.allNone}% は、登録簿にも結びついた論文にも結果が見当たらない。`);
  h.en.push(`Of ${s.trials.toLocaleString('en')} completed trials on ClinicalTrials.gov, ${s.allNone}% have no results on the registry or in any linked paper.`);
  h.zh.push(`ClinicalTrials.gov 上已完成的 ${s.trials.toLocaleString('en')} 项临床试验中，${s.allNone}% 在登记库和关联论文中都找不到结果。`);
  h.ko.push(`ClinicalTrials.gov에서 완료된 임상시험 ${s.trials.toLocaleString('en')}건 중 ${s.allNone}%는 등록부에도 연결된 논문에도 결과가 없다.`);
  h.es.push(`De ${s.trials.toLocaleString('en')} ensayos completados en ClinicalTrials.gov, el ${s.allNone}% no tiene resultados ni en el registro ni en artículos vinculados.`);
  const cv = out.views.find(v => v.id === 'countries'), ranked = top(cv);
  const hi = ranked[0], us = cv.rows.find(r => r.key === 'US'), jp = cv.rows.find(r => r.key === 'JP');
  if (hi && us) {
    const n = l => cname(hi.key, l), u = l => cname('US', l);
    h.ja.push(`国内だけで行われた試験で見ると、最も高い${n('ja')}は${hi.none}%、${u('ja')}は${us.none}%。`);
    h.en.push(`For single-country trials, the highest is ${n('en')} at ${hi.none}%; the ${u('en')} is at ${us.none}%.`);
    h.zh.push(`仅在一国进行的试验中，最高的${n('zh')}为${hi.none}%，${u('zh')}为${us.none}%。`);
    h.ko.push(`한 나라에서만 한 시험 기준으로 가장 높은 곳은 ${n('ko')}(${hi.none}%), ${u('ko')}은 ${us.none}%.`);
    h.es.push(`En ensayos de un solo país, el más alto es ${n('es')} con ${hi.none}%; ${u('es')}, ${us.none}%.`);
  }
  if (jp) {
    const rk = ranked.findIndex(r => r.key === 'JP') + 1;
    h.ja.push(`日本国内だけの試験は${jp.n}件で、結果が見当たらないのは${jp.none}%（${ranked.length}か国中、高い方から${rk}番目）。`);
    h.en.push(`Japan: ${jp.n} single-country trials, ${jp.none}% with no results anywhere (${rk} of ${ranked.length}, highest first).`);
    h.zh.push(`日本：仅在国内进行的试验${jp.n}项，找不到结果的占${jp.none}%（${ranked.length}国中由高到低第${rk}）。`);
    h.ko.push(`일본: 국내만의 시험 ${jp.n}건, 결과 없음 ${jp.none}%(${ranked.length}개국 중 높은 쪽에서 ${rk}번째).`);
    h.es.push(`Japón: ${jp.n} ensayos nacionales, ${jp.none}% sin resultados (puesto ${rk} de ${ranked.length}, de mayor a menor).`);
  }
  const t = out.views.find(v => v.id === 'by-type').rows, ind = t.find(r => r.key === 'INDUSTRY'), oth = t.find(r => r.key === 'OTHER');
  if (ind && oth) {
    h.ja.push(`企業の試験は${ind.none}%、大学・病院などの試験は${oth.none}%。登録簿に結果を載せた割合は企業${ind.reg}%に対し大学・病院など${oth.reg}%。`);
    h.en.push(`Industry trials: ${ind.none}% with no results anywhere; universities and hospitals: ${oth.none}%. Results on the registry: ${ind.reg}% vs ${oth.reg}%.`);
    h.zh.push(`企业试验找不到结果的占${ind.none}%，大学和医院等占${oth.none}%。在登记库公布结果的比例为企业${ind.reg}%、大学和医院等${oth.reg}%。`);
    h.ko.push(`기업 시험 ${ind.none}%, 대학·병원 등 ${oth.none}%. 등록부 결과 게시 비율은 기업 ${ind.reg}% 대 대학·병원 등 ${oth.reg}%.`);
    h.es.push(`Ensayos de la industria: ${ind.none}% sin resultados; universidades y hospitales: ${oth.none}%. Con resultados en el registro: ${ind.reg}% frente a ${oth.reg}%.`);
  }
  return h;
}
