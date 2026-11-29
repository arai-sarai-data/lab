// 共通の表示：タブ・並べ替え・絞り込み・順位の変化・Xで共有・CSV
(function () {
  const P = window.PAGE, U = P.ui, lang = P.lang;
  const HL = { ja: 'ja', en: 'en', zh: 'zh-Hans', ko: 'ko', es: 'es' }[lang] || lang;
  let regions; try { regions = new Intl.DisplayNames([HL], { type: 'region' }); } catch (e) { regions = null; }
  const cname = c => { try { return (regions && regions.of(c)) || c; } catch (e) { return c; } };
  const nf = d => new Intl.NumberFormat(HL, { maximumFractionDigits: d, minimumFractionDigits: d });
  const app = document.getElementById('app');
  const el = (t, a, ...k) => { const e = document.createElement(t); if (a) for (const [x, y] of Object.entries(a)) { if (x === 'class') e.className = y; else if (x.startsWith('on')) e.addEventListener(x.slice(2), y); else e.setAttribute(x, y); } k.flat().forEach(c => c != null && e.append(c)); return e; };

  function text(row, c) {
    const v = row[c.key];
    if (c.type === 'country') return cname(v);
    if (c.type === 'i18n') return v ? (v[lang] || v.en) : '';
    return v == null ? '' : String(v);
  }
  function fmt(v, c) {
    if (v == null || !isFinite(v)) return '—';
    const d = c.digits ?? (c.type === 'pct' ? 1 : 0);
    const s = nf(d).format(v);
    return (c.signed && v > 0 ? '+' : '') + s + (c.type === 'pct' ? '%' : '');
  }

  fetch(P.dataUrl, { cache: 'no-cache' }).then(r => r.json()).then(D => {
    app.textContent = '';
    const tabs = el('div', { class: 'tabs', role: 'tablist' });
    const panel = el('div', { class: 'panel', role: 'tabpanel' });
    app.append(tabs, panel);
    const views = D.views;
    const btns = views.map(v => el('button', { role: 'tab', 'aria-selected': 'false', onclick: () => show(v.id, true) }, v.title[lang]));
    tabs.append(...btns);
    const state = {};

    function show(id, push) {
      const v = views.find(x => x.id === id) || views[0];
      btns.forEach((b, i) => b.setAttribute('aria-selected', views[i] === v));
      if (push) history.replaceState(null, '', '#' + v.id);
      const st = state[v.id] ||= { key: v.sort.key, dir: v.sort.dir, q: '' };
      panel.textContent = '';
      const q = el('input', { type: 'search', placeholder: U.search, value: st.q, oninput: e => { st.q = e.target.value; draw(); } });
      const share = el('button', { onclick: () => doShare(v, st) }, U.share);
      const csv = el('button', { class: 'ghost', onclick: () => doCsv(v, st) }, U.csv);
      const table = el('table');
      panel.append(el('h2', null, v.title[lang]), el('p', { class: 'desc' }, v.desc[lang]), el('div', { class: 'tools' }, q, share, csv), el('div', { class: 'scroll' }, table), el('p', { class: 'note' }, U.rankNote));
      const maxes = {};
      v.columns.forEach(c => { if (c.bar) maxes[c.key] = Math.max(...v.rows.map(r => Math.abs(r[c.key] || 0)), 1e-9); });

      function sorted() {
        const c = v.columns.find(x => x.key === st.key) || {};
        const isText = c.type === 'text' || c.type === 'country' || c.type === 'i18n';
        const rows = v.rows.filter(r => !st.q || v.columns.some(cc => (cc.type === 'text' || cc.type === 'country' || cc.type === 'i18n') && text(r, cc).toLowerCase().includes(st.q.toLowerCase())));
        return rows.sort((a, b) => {
          if (isText) return text(a, c).localeCompare(text(b, c), HL) * st.dir;
          const x = a[st.key], y = b[st.key];
          if (x == null) return 1; if (y == null) return -1;
          return (x - y) * st.dir;
        });
      }
      function draw() {
        table.textContent = '';
        const head = el('tr', null, el('th', null, U.rank), v.columns.map(c => {
          const th = el('th', { class: /text|country|i18n/.test(c.type) ? 't' : '', onclick: () => { st.dir = st.key === c.key ? -st.dir : (/text|country|i18n/.test(c.type) ? 1 : -1); st.key = c.key; draw(); } }, c.label[lang]);
          if (st.key === c.key) th.setAttribute('aria-sort', st.dir > 0 ? 'ascending' : 'descending');
          return th;
        }));
        const tb = el('tbody');
        const isDefault = st.key === v.sort.key && st.dir === v.sort.dir;
        sorted().forEach((r, i) => {
          let chg = null;
          if (isDefault && v.hasPrev) {
            if (r._prev == null) chg = el('span', { class: 'chg new' }, U.newEntry);
            else if (r._prev !== r._rank) chg = el('span', { class: 'chg ' + (r._prev > r._rank ? 'up' : 'down') }, (r._prev > r._rank ? '▲' : '▼') + Math.abs(r._prev - r._rank));
          }
          const tr = el('tr', { class: v.highlight && r.country === v.highlight ? 'hl' : '' }, el('td', { class: 'r' }, String(isDefault ? r._rank : i + 1), chg));
          v.columns.forEach(c => {
            if (/text|country|i18n/.test(c.type)) {
              const t = text(r, c);
              tr.append(el('td', { class: 't' }, c.link && r[c.link] ? el('a', { href: r[c.link], rel: 'noopener', target: '_blank' }, t) : t));
            } else {
              const val = r[c.key];
              const showBar = c.bar && c.key === st.key;
              const td = el('td', { class: showBar ? 'bar' + (val < 0 ? ' neg' : '') : '' }, fmt(val, c));
              if (showBar && val != null) td.append(el('i', { style: `width:${Math.min(100, Math.abs(val) / maxes[c.key] * 100)}%` }));
              tr.append(td);
            }
          });
          tb.append(tr);
        });
        table.append(el('thead', null, head), tb);
      }
      draw();
    }

    function label(r, v) { const c = v.columns.find(x => /text|country|i18n/.test(x.type)); return text(r, c); }
    function doShare(v, st) {
      const c = v.columns.find(x => x.key === v.sort.key);
      const top = [...v.rows].sort((a, b) => a._rank - b._rank).slice(0, 3);
      const lines = top.map(r => `${r._rank}. ${label(r, v)} ${fmt(r[c.key], c)}`);
      const jp = v.highlight && v.rows.find(r => r.country === v.highlight);
      if (jp && jp._rank > 3) lines.push(`… ${jp._rank}. ${label(jp, v)} ${fmt(jp[c.key], c)}`);
      const t = `${v.title[lang]}\n${lines.join('\n')}\n#${U.hashtag}\n`;
      const url = P.url + '#' + v.id;
      window.open('https://x.com/intent/post?text=' + encodeURIComponent(t) + '&url=' + encodeURIComponent(url), '_blank', 'noopener');
    }
    function doCsv(v) {
      const head = [U.rank].concat(v.columns.map(c => c.label[lang]));
      const rows = [...v.rows].sort((a, b) => a._rank - b._rank).map(r => [r._rank].concat(v.columns.map(c => /text|country|i18n/.test(c.type) ? text(r, c) : (r[c.key] ?? ''))));
      const csv = String.fromCharCode(0xFEFF) + [head].concat(rows).map(a => a.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: `${P.id}-${v.id}.csv` });
      document.body.append(a); a.click(); a.remove();
    }
    show(location.hash.slice(1), false);
    window.addEventListener('hashchange', () => show(location.hash.slice(1), false));
  }).catch(e => { app.textContent = 'データを読み込めませんでした / Failed to load data: ' + e.message; });
})();
