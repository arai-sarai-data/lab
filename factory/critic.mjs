// 自己点検：毎回の更新で機械的に「疑う」。結果は data/critic.json と公開ページ /quality/ に出す。
// 成長担当（定期タスクの Claude）はこの結果を読んで直す・作り直す・やめるを判断する。
const DAY = 864e5;

function med(a) { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; }
function q(a, p) { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; }

export function checkSite({ site, rawFile, out, prev, status, LANGS }) {
  const f = [];
  const add = (level, msg) => f.push({ level, msg });
  const m = site.meta;
  // 1. 取得
  if (status && status.ok === false) add('error', `今回の収集に失敗し、前回のデータを表示中: ${status.error}`);
  if (status?.errors?.length) add('warn', `取得エラー ${status.errors.length} 件（再試行後も失敗）`);
  const age = (Date.now() - new Date(rawFile.collectedAt)) / DAY;
  if (age > 15) add('error', `データが ${Math.round(age)} 日前のまま`);
  // 2. 翻訳漏れ
  const need = [['title', m.title], ['tagline', m.tagline], ['method', m.method]];
  for (const v of out.views) { need.push([`view ${v.id} title`, v.title], [`view ${v.id} desc`, v.desc]); v.columns.forEach(c => need.push([`view ${v.id} col ${c.key}`, c.label])); }
  for (const [name, obj] of need) for (const l of LANGS) if (!obj?.[l]) add('error', `翻訳漏れ: ${name} (${l})`);
  // 3. 表ごとの点検
  for (const v of out.views) {
    const n = v.rows.length;
    if (n < (v.minRows ?? 10)) add('error', `「${v.title.ja}」の行が ${n} 行しかない`);
    const pv = prev?.views?.find(p => p.id === v.id);
    if (pv && pv.rows.length >= 10 && n < pv.rows.length * 0.75) add('warn', `「${v.title.ja}」の行数が前回 ${pv.rows.length} → ${n} に減少`);
    for (const c of v.columns.filter(c => c.type === 'num' || c.type === 'pct')) {
      const vals = v.rows.map(r => r[c.key]);
      const nulls = vals.filter(x => x == null || !isFinite(x)).length;
      if (n && c.key === v.sort.key && nulls / n > 0.3) add('warn', `「${v.title.ja}」の「${c.label.ja}」が ${Math.round(nulls / n * 100)}% 空欄`);
      const ok = vals.filter(x => x != null && isFinite(x));
      if (c.type === 'pct' && !c.signed && ok.some(x => x < 0 || x > 100)) add('error', `「${c.label.ja}」に0〜100%の範囲外の値`);
      // 極端な値（上位が中央値の何十倍か）→ 小さな分母によるゆがみを疑う
      if (ok.length >= 10 && c.key === v.sort.key && !c.noOutlier) {  // noOutlier：もともと偏りが大きい総数の列
        const md = med(ok.map(Math.abs)), q3 = q(ok, 0.75), q1 = q(ok, 0.25), iqr = q3 - q1;
        const extreme = ok.filter(x => iqr > 0 && (x > q3 + 8 * iqr || x < q1 - 8 * iqr));
        if (extreme.length) add('warn', `「${v.title.ja}」の並べ替え列に極端な値が ${extreme.length} 件（中央値 ${md}、最大 ${Math.max(...ok)}）。分母が小さすぎないか確認`);
      }
    }
    // 4. 前回との比較：上位10件の総入れ替えはデータの不具合を疑う
    if (pv && pv.rows.length >= 10 && n >= 10) {
      const top = a => new Set([...a].sort((x, y) => (x[v.sort.key] - y[v.sort.key]) * v.sort.dir).slice(0, 10).map(r => r.key));
      const A = top(pv.rows), B = top(v.rows); let same = 0; B.forEach(k => A.has(k) && same++);
      if (same <= 2) add('warn', `「${v.title.ja}」の上位10件が前回とほぼ総入れ替え（共通 ${same} 件）`);
    }
  }
  if (typeof site.selfCheck === 'function') { try { site.selfCheck(out, add); } catch (e) { add('error', `selfCheck の例外: ${e.message}`); } }
  const err = f.filter(x => x.level === 'error').length, warn = f.filter(x => x.level === 'warn').length;
  return { ok: err === 0, score: Math.max(0, 100 - err * 25 - warn * 5), errors: err, warns: warn, findings: f, collectedAt: rawFile.collectedAt };
}
