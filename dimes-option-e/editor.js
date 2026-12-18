// Dime edit mode. Loaded only when the URL has ?edit.
// The page being edited runs in an iframe (?frame), so Phone / Tablet / Desktop widths trigger the real
// mobile and tablet layouts. The panel lives in the outer page and edits the iframe's document.
// Click any outlined text to change it; use the sliders for spacing and sizes; Save commits site.json to GitHub,
// which triggers a Cloudflare rebuild. Plain text only, and every number stays inside the limits in src/limits.mjs.
(async () => {
  const LIMITS = JSON.parse(document.getElementById('dime-limits').textContent);
  const VARS = { contentWidth: ['--maxw', 'px'], sectionGap: ['--gap', 'px'], nameSize: ['--name', 'px'], taglineSize: ['--h1', 'px'], bodySize: ['--body', 'px'], lineHeight: ['--lh', ''], photoHeight: ['--photo', ''], nameWeight: ['--nw', ''], headingWeight: ['--hw', ''], bodyWeight: ['--bw', ''] };
  const TOKEN_KEY = 'dime-gh-token';
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };

  let site, saved;
  try {
    site = await (await fetch('site.json', { cache: 'no-store' })).json();
  } catch (e) {
    alertBar('Edit mode could not load site.json.');
    return;
  }
  site.style = site.style || {};
  Object.keys(LIMITS).forEach((k) => { if (!Number.isFinite(Number(site.style[k]))) site.style[k] = LIMITS[k].min; });
  saved = JSON.stringify(site);

  const get = (path) => path.split('.').reduce((o, k) => o?.[k], site);
  const set = (path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], site)[last] = v; };
  const dirty = () => JSON.stringify(site) !== saved;

  // ---------- styles: PAGE_CSS goes inside the frame, panel CSS in the outer page ----------
  const PAGE_CSS = `
  [data-edit]{outline:1px dashed color-mix(in srgb,var(--ink) 35%,transparent);outline-offset:3px;cursor:text;border-radius:1px}
  [data-edit]:hover,[data-edit]:focus{outline:1px solid #2f6fed;background:color-mix(in srgb,#2f6fed 7%,transparent)}
  [data-edit]:empty::before{content:'(empty)';color:#c62828}
  h1[data-edit],h2[data-edit],p[data-edit],dd[data-edit]{width:fit-content;max-width:100%}
  .ed-li{display:flex;align-items:baseline;gap:8px}
  .ed-x,.ed-add{font:500 12px/1 "DM Sans",system-ui,sans-serif;border:1px solid var(--line);background:var(--bg);color:var(--soft);border-radius:999px;cursor:pointer}
  .ed-x{width:22px;height:22px;flex:none;opacity:.6}.ed-x:hover{opacity:1;color:#c62828;border-color:#c62828}
  .ed-add{margin-top:8px;padding:7px 12px}.ed-add:hover{color:var(--ink);border-color:var(--ink)}
  .ed-preview [data-edit],.ed-preview [data-edit]:hover{outline:none;background:none;cursor:auto}
  .ed-preview .ed-x,.ed-preview .ed-addrow{display:none}
  .mode{display:none}`;
  const css = document.createElement('style');
  css.textContent = `
  body.ed-on>*:not(.ed):not(.ed-stage):not(#gate){display:none!important}
  body.ed-on{overflow:hidden}
  .ed-stage{position:fixed;inset:0;z-index:10;display:flex;justify-content:center;background:color-mix(in srgb,var(--ink) 8%,var(--bg))}
  .ed-stage iframe{border:0;height:100%;width:100%;background:var(--bg);transition:width .2s}
  .ed-stage.framed{padding:16px}
  .ed-stage.framed iframe{box-shadow:0 0 0 1px var(--line),0 10px 40px rgba(0,0,0,.12);border-radius:6px}
  @media(min-width:1000px){.ed-stage.framed.roomy{padding-left:352px}}
  .ed{position:fixed;left:16px;bottom:16px;z-index:20;width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;background:var(--bg);color:var(--ink);border:1px solid var(--ink);font:14px/1.4 "DM Sans",system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.18)}
  .ed header{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid var(--line)}
  .ed header b{font:500 13px/1 Helvetica,"Helvetica Neue",Arial,sans-serif;letter-spacing:.6px;text-transform:uppercase}
  .ed .body{padding:8px 14px 14px;display:grid;gap:12px}
  .ed .row{display:grid;gap:4px}
  .ed .row div{display:flex;justify-content:space-between;color:var(--soft);font-size:13px}
  .ed .row output{color:var(--ink);font-variant-numeric:tabular-nums}
  .ed input[type=range]{width:100%;min-height:24px;accent-color:var(--ink);padding:0;border:0}
  .ed .seg{display:flex;gap:6px;margin-top:2px}
  .ed .seg button{flex:1;min-height:34px;font:500 13px/1 "DM Sans",system-ui,sans-serif;color:var(--soft);background:var(--bg);border:1px solid var(--line);border-radius:3px;cursor:pointer;transition:background .12s,color .12s,border-color .12s}
  .ed .seg button:hover{color:var(--ink);border-color:var(--soft)}
  .ed .seg button[aria-pressed=true]{background:color-mix(in srgb,var(--ink) 86%,var(--bg));border-color:transparent;color:var(--bg)}
  .ed input[type=password],.ed input[type=text]{font:14px/1.3 "DM Sans",system-ui,sans-serif;border:1px solid var(--line);padding:8px;min-height:36px}
  .ed .acts{display:flex;flex-wrap:wrap;gap:8px}
  .ed button.b{font:500 12px/1 Helvetica,"Helvetica Neue",Arial,sans-serif;letter-spacing:.6px;text-transform:uppercase;min-height:38px;padding:0 14px;border:1px solid var(--ink);background:var(--bg);color:var(--ink);cursor:pointer}
  .ed button.b.primary{background:var(--ink);color:var(--bg)}
  .ed button.b:disabled{opacity:.4;cursor:default}
  .ed .msg{font-size:13px;color:var(--soft);min-height:1.4em}
  .ed details summary{cursor:pointer;color:var(--soft);font-size:13px}
  .ed .min{background:none;border:0;color:var(--soft);cursor:pointer;font-size:18px;line-height:1;padding:4px 6px}
  .ed.small .body{display:none}
  .ed .hint{margin:4px 0 0;font-size:13px;color:var(--soft)}`;
  document.head.append(css);

  // ---------- the stage: the page itself, in an iframe ----------
  const stage = document.createElement('div'); stage.className = 'ed-stage';
  const frame = document.createElement('iframe'); frame.title = 'Page being edited';
  const fu = new URL(location.href); fu.searchParams.delete('edit'); fu.searchParams.set('frame', ''); frame.src = fu.toString();
  stage.append(frame); document.body.append(stage); document.body.classList.add('ed-on');
  await new Promise((r) => frame.addEventListener('load', r, { once: true }));
  const doc = frame.contentDocument, root = doc.documentElement;
  const st = doc.createElement('style'); st.textContent = PAGE_CSS; doc.head.append(st);

  // ---------- inline text editing ----------
  const pastePlain = (e) => { e.preventDefault(); doc.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain').replace(/\s+/g, ' ')); };
  let preview = false;
  const setEditable = (el, on) => {
    if (!on) { el.contentEditable = 'false'; return; }
    try { el.contentEditable = 'plaintext-only'; } catch (e) {}
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  };
  const wire = (el) => {
    setEditable(el, !preview);
    el.spellcheck = true;
    el.addEventListener('paste', pastePlain);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
    el.addEventListener('input', () => {
      const v = el.textContent.replace(/\s+/g, ' ').trim();
      set(el.dataset.edit, v);
      if (el.dataset.edit === 'contact.email') el.closest('a').href = 'mailto:' + v;
      if (el.dataset.edit === 'contact.instagram') el.closest('a').href = 'https://www.instagram.com/' + encodeURIComponent(v) + '/';
      update();
    });
  };
  doc.querySelectorAll('[data-edit]').forEach(wire);
  // Links shouldn't navigate while editing them.
  doc.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.querySelector('[data-edit]') || e.target.closest('a[data-edit]')) e.preventDefault(); }, true);

  // Service lists: remove (×) and add items.
  const drawList = (ul) => {
    const path = ul.dataset.list, items = get(path);
    ul.innerHTML = '';
    items.forEach((txt, j) => {
      const li = doc.createElement('li'); li.className = 'ed-li';
      const span = doc.createElement('span'); span.dataset.edit = `${path}.${j}`; span.textContent = txt; wire(span);
      const x = doc.createElement('button'); x.type = 'button'; x.className = 'ed-x'; x.textContent = '×'; x.title = 'Remove';
      x.onclick = () => { items.splice(j, 1); drawList(ul); update(); };
      li.append(span, x); ul.append(li);
    });
    const add = doc.createElement('button'); add.type = 'button'; add.className = 'ed-add'; add.textContent = '+ Add line';
    add.onclick = () => { if (items.length >= 8) return; items.push('New line'); drawList(ul); update(); const last = ul.querySelectorAll('[data-edit]'); const el = last[last.length - 1]; el.focus(); doc.getSelection().selectAllChildren(el); };
    add.disabled = items.length >= 8;
    const li = doc.createElement('li'); li.className = 'ed-addrow'; li.append(add); ul.append(li);
  };
  doc.querySelectorAll('[data-list]').forEach(drawList);

  // ---------- panel ----------
  const panel = document.createElement('section');
  panel.className = 'ed'; panel.setAttribute('aria-label', 'Edit mode');
  const fmt = (k, v) => { if (LIMITS[k].names) return LIMITS[k].names[v] ?? String(v); const u = LIMITS[k].unit; return u === 'px' || u.startsWith('%') ? `${v}${u}` : u ? `${v} ${u}` : `${v}`; };
  // Three values or fewer: little option boxes. More: a slider.
  const choices = (l) => { const n = Math.round((l.max - l.min) / l.step) + 1; return n <= 3 ? Array.from({ length: n }, (_, i) => Math.round((l.min + i * l.step) * 1000) / 1000) : null; };
  const rows = Object.entries(LIMITS).map(([k, l]) => {
    const opts = choices(l);
    return opts
      ? `<div class="row" role="group" aria-labelledby="lb-${k}"><div><span id="lb-${k}">${l.label}</span></div>
         <div class="seg" id="s-${k}">${opts.map((v) => `<button type="button" data-v="${v}">${fmt(k, v)}</button>`).join('')}</div></div>`
      : `<label class="row"><div><span>${l.label}</span><output id="o-${k}"></output></div>
         <input type="range" id="r-${k}" min="${l.min}" max="${l.max}" step="${l.step}"></label>`;
  }).join('');
  panel.innerHTML = `
    <header><b>Edit mode</b><span><button class="min" id="ed-min" title="Minimise" aria-label="Minimise">${innerWidth < 700 ? '+' : '–'}</button></span></header>
    <div class="body">
      <div class="row" role="group" aria-labelledby="lb-view"><div><span id="lb-view">View</span></div>
        <div class="seg" id="ed-view"><button type="button" data-v="edit" aria-pressed="true">Editing</button><button type="button" data-v="preview" aria-pressed="false">Preview</button></div>
        <p class="hint" id="ed-hint">Outlined text can be clicked and changed.</p></div>
      <div class="row" role="group" aria-labelledby="lb-dev" id="ed-devrow"><div><span id="lb-dev">Screen</span><output id="ed-devw"></output></div>
        <div class="seg" id="ed-dev"><button type="button" data-v="390">Phone</button><button type="button" data-v="768">Tablet</button><button type="button" data-v="full" aria-pressed="true">Desktop</button></div></div>
      ${rows}
      <details id="ed-tok"><summary>GitHub token</summary>
        <div class="row" style="margin-top:8px"><input type="password" id="ed-token" placeholder="github_pat_…" autocomplete="off">
        <div><span>Fine-grained token, this repo only, Contents: read and write. Kept in this browser.</span></div></div>
      </details>
      <div class="acts">
        <button class="b primary" id="ed-save">Save</button>
        <button class="b" id="ed-reset">Undo all</button>
        <button class="b" id="ed-copy">Copy JSON</button>
        <button class="b" id="ed-exit">Exit</button>
      </div>
      <p class="msg" id="ed-msg" role="status" aria-live="polite"></p>
    </div>`;
  document.body.append(panel);
  if (innerWidth < 700) panel.classList.add('small');
  // View: Editing shows outlines and the list controls; Preview shows the page as visitors see it (sliders still work).
  const setView = (v) => {
    preview = v === 'preview';
    root.classList.toggle('ed-preview', preview);
    doc.querySelectorAll('[data-edit]').forEach((el) => setEditable(el, !preview));
    if (preview && doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
    panel.querySelectorAll('#ed-view button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v));
    panel.querySelector('#ed-hint').textContent = preview ? 'Showing the page as visitors see it. Sliders still work.' : 'Outlined text can be clicked and changed.';
  };
  panel.querySelector('#ed-view').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.v); });
  const $ = (id) => panel.querySelector('#' + id);
  // Screen: Phone and Tablet squeeze the frame so the real breakpoints apply. Desktop fills the window.
  let device = 'full';
  const setDevice = (v) => {
    device = v;
    const full = v === 'full';
    frame.style.width = full ? '100%' : v + 'px';
    stage.classList.toggle('framed', !full);
    stage.classList.toggle('roomy', !full && !panel.classList.contains('small'));
    $('ed-dev').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v));
    $('ed-devw').textContent = full ? `${innerWidth}px` : `${v}px`;
  };
  $('ed-dev').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setDevice(b.dataset.v); });
  addEventListener('resize', () => setDevice(device));
  if (innerWidth < 820) $('ed-devrow').hidden = true;
  setDevice('full');
  const msg = (t) => { $('ed-msg').textContent = t; };

  const applyStyle = () => Object.entries(VARS).forEach(([k, [v, u]]) => {
    root.style.setProperty(v, site.style[k] + u);
    if (choices(LIMITS[k])) { $('s-' + k).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.v) === Number(site.style[k]))); return; }
    $('o-' + k).textContent = fmt(k, site.style[k]);
    $('r-' + k).value = site.style[k];
  });
  Object.keys(LIMITS).forEach((k) => {
    const l = LIMITS[k];
    if (choices(l)) {
      $('s-' + k).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; site.style[k] = Number(b.dataset.v); applyStyle(); update(); });
    } else {
      $('r-' + k).addEventListener('input', (e) => { site.style[k] = Math.min(l.max, Math.max(l.min, Number(e.target.value))); applyStyle(); update(); });
    }
  });
  applyStyle();

  const repoOk = site.editor && /^[\w.-]+\/[\w.-]+$/.test(site.editor.repo || '') && !/^OWNER\//.test(site.editor.repo);
  $('ed-token').value = store.get(TOKEN_KEY) || '';
  if (!$('ed-token').value && repoOk) $('ed-tok').open = true;
  if (!repoOk) $('ed-tok').hidden = true;
  $('ed-token').addEventListener('change', (e) => store.set(TOKEN_KEY, e.target.value.trim()));

  function update() {
    $('ed-save').disabled = !dirty();
    $('ed-reset').disabled = !dirty();
    if (dirty()) msg(repoOk ? 'Unsaved changes.' : 'Unsaved changes. Save downloads site.json.');
    else if (!repoOk) msg('Not connected to a repo: Save downloads site.json to this device.');
  }
  update();

  $('ed-min').onclick = () => { panel.classList.toggle('small'); $('ed-min').textContent = panel.classList.contains('small') ? '+' : '–'; setDevice(device); };
  $('ed-reset').onclick = () => { if (!dirty()) return; location.reload(); };
  $('ed-exit').onclick = () => {
    if (dirty() && !window.confirm('Leave without saving?')) return;
    const u = new URL(location.href); u.searchParams.delete('edit'); location.href = u.toString();
  };
  $('ed-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(site, null, 2) + '\n'); msg('Copied site.json to the clipboard.'); }
    catch (e) { msg('Couldn\u2019t copy. Your browser blocked the clipboard.'); }
  };
  window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- save: commit site.json through the GitHub API ----------
  const b64 = (s) => { const bytes = new TextEncoder().encode(s); let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin); };
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(site, null, 2) + '\n'], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'site.json' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    saved = JSON.stringify(site);
    update();
    msg('Downloaded site.json. Commit it to the repo (replace site.json) to publish.');
  };
  $('ed-save').onclick = async () => {
    if (!repoOk) { download(); return; }
    const token = $('ed-token').value.trim();
    if (!token) { $('ed-tok').open = true; $('ed-token').focus(); msg('Paste your GitHub token first.'); return; }
    store.set(TOKEN_KEY, token);
    const { repo, branch = 'main', path = 'site.json' } = site.editor;
    const api = `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    $('ed-save').disabled = true; msg('Saving…');
    try {
      const cur = await fetch(`${api}?ref=${encodeURIComponent(branch)}`, { headers, cache: 'no-store' });
      if (cur.status === 401) throw new Error('GitHub rejected the token. Check it hasn\u2019t expired.');
      if (cur.status === 404) throw new Error(`Can\u2019t see ${repo}. Check the token has access to that repo.`);
      if (!cur.ok) throw new Error(`GitHub said ${cur.status}.`);
      const { sha } = await cur.json();
      const res = await fetch(api, {
        method: 'PUT', headers,
        body: JSON.stringify({ message: 'Edit site content (edit mode)', content: b64(JSON.stringify(site, null, 2) + '\n'), sha, branch }),
      });
      if (res.status === 409) throw new Error('site.json changed on GitHub since you opened this page. Reload and redo your change.');
      if (res.status === 403) throw new Error('The token can read but not write. Give it Contents: read and write.');
      if (!res.ok) throw new Error(`GitHub said ${res.status}.`);
      saved = JSON.stringify(site);
      update();
      msg('Saved. The live site updates in about a minute.');
    } catch (e) {
      msg(e.message || 'Save failed.');
      update();
    }
  };

  function alertBar(t) { const p = document.createElement('p'); p.textContent = t; p.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:20;background:#c62828;color:#fff;padding:10px 14px;margin:0'; document.body.append(p); }
})();
