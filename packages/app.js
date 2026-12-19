// app.js — Package Tracker client (GitHub Pages front end, Cloudflare Worker API).
// The list key (hash) is the credential. It lives in the URL fragment (#h=...),
// which is never sent to servers, and in localStorage for return visits.

const TURNSTILE_SITE_KEY = '0x4AAAAAAG2lSj5c7g_UcN3S';

// Your deployed Worker URL (no trailing slash).
const API = 'https://packagetrack.mehughes124.workers.dev';

const LS_KEY = 'packagetrack:hash';

let hash = null;
let packages = [];

const $ = (id) => document.getElementById(id);

// ---------- list key in URL ----------
function hashFromUrl() {
  const m = location.hash.match(/[#&]h=([A-Za-z0-9]+)/);
  return m ? m[1] : null;
}
// A link sent by the bookmarklet arrives as #h=<key>&add=<url>.
function addFromUrl() {
  const m = location.hash.match(/[#&]add=([^&]*)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]).trim() || null; } catch { return null; }
}
function setUrlHash(h) {
  history.replaceState(null, '', `${location.pathname}#h=${h}`);
}
function listUrl() {
  return `${location.origin}${location.pathname}#h=${hash}`;
}

// ---------- API ----------
async function apiGet(h) {
  const r = await fetch(`${API}/api/d/${h}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`couldn't load the list (${r.status})`);
  return r.json();
}
async function apiPut(h, doc) {
  const r = await fetch(`${API}/api/d/${h}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(doc),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || `save failed (${r.status})`);
  }
}
async function apiClaim(token) {
  const r = await fetch(`${API}/api/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || `couldn't create the list (${r.status})`);
  }
  return r.json();
}

// ---------- toast ----------
let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

// ---------- reading a saved link back ----------
const CARRIERS = [
  [/(^|\.)ups\.com$/, 'UPS'],
  [/(^|\.)fedex\.com$/, 'FedEx'],
  [/(^|\.)usps\.com$/, 'USPS'],
  [/(^|\.)dhl\.(com|de)$/, 'DHL'],
  [/(^|\.)amazon\.[a-z.]+$/, 'Amzn'],
  [/(^|\.)ontrac\.com$/, 'OnTrac'],
  [/(^|\.)canadapost(-postescanada)?\.ca$/, 'CPost'],
  [/(^|\.)royalmail\.com$/, 'RM'],
];

function describeLink(link) {
  let u;
  try { u = new URL(link); } catch { return { stamp: 'Link', detail: link }; }
  const host = u.hostname.replace(/^www\./, '');
  const hit = CARRIERS.find(([re]) => re.test(host));
  const stamp = hit ? hit[1] : host.split('.')[0].slice(0, 5);

  // Find the tracking number: a query value or path segment that looks like one.
  const candidates = [...u.searchParams.values(), ...u.pathname.split('/')];
  const number = candidates
    .map((s) => decodeURIComponent(s).replace(/\s+/g, ''))
    .find((s) => /^[A-Z0-9]{8,40}$/i.test(s) && /\d{4,}/.test(s));

  return { stamp, detail: number ? number.toUpperCase() : host };
}

// ---------- rendering ----------
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
function renderStatus() {
  const n = packages.length;
  const count = n < WORDS.length ? WORDS[n] : String(n);
  $('status').textContent =
    n === 0 ? 'Nothing tracked yet.'
    : `${count} package${n === 1 ? '' : 's'} on the way.`;
}

const TRASH_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6"/></svg>';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function renderList() {
  renderStatus();
  const list = $('ledger');
  list.innerHTML = '';

  if (!packages.length) {
    const li = el('li', 'empty');
    const ring = el('span', 'empty-stamp'); ring.setAttribute('aria-hidden', 'true');
    const text = el('div');
    text.append(
      el('p', 'lead', 'Ready for your first package'),
      el('p', 'sub', 'Paste a tracking number or link and the carrier is recognized for you.')
    );
    li.append(ring, text);
    list.appendChild(li);
    return;
  }

  packages.forEach((pkg, index) => {
    const { stamp, detail } = describeLink(pkg.link);
    const li = el('li', 'entry');

    const s = el('span', stamp.length > 3 ? 'stamp long' : 'stamp', stamp);
    s.setAttribute('aria-hidden', 'true');

    const main = el('div', 'entry-main');
    main.append(el('p', 'entry-name', pkg.name), el('p', 'entry-meta', detail));
    main.lastChild.title = pkg.link;

    const actions = el('div', 'entry-actions');
    const track = el('a', 'track', 'Track');
    track.href = pkg.link;
    track.target = '_blank';
    track.rel = 'noopener noreferrer';
    track.setAttribute('aria-label', `Track ${pkg.name}`);

    const remove = el('button', 'remove');
    remove.type = 'button';
    remove.innerHTML = TRASH_SVG;
    remove.setAttribute('aria-label', `Remove ${pkg.name}`);
    remove.addEventListener('click', () => confirmRemove(li, index));

    actions.append(track, remove);
    li.append(s, main, actions);
    list.appendChild(li);
  });
}

function confirmRemove(li, index) {
  const name = packages[index].name;
  li.className = 'entry confirming';
  li.innerHTML = '';

  const text = el('p', 'confirm-text');
  text.append('Remove ', el('strong', null, name), ' from the list?');

  const actions = el('div', 'entry-actions');
  const keep = el('button', 'btn btn-quiet btn-sm', 'Keep');
  const go = el('button', 'btn btn-danger btn-sm', 'Remove');
  keep.type = go.type = 'button';
  keep.addEventListener('click', renderList);
  go.addEventListener('click', () => removePackage(index));
  actions.append(keep, go);

  li.append(text, actions);
  go.focus();
}

// ---------- changes (optimistic, rolled back on failure) ----------
async function commit(next, successMsg) {
  const prev = packages;
  packages = next;
  renderList();
  try {
    await apiPut(hash, { packages });
    if (successMsg) toast(successMsg);
    return true;
  } catch (err) {
    packages = prev;
    renderList();
    toast(`Not saved: ${err.message}. Try again.`);
    return false;
  }
}
function removePackage(index) {
  const name = packages[index].name;
  return commit(packages.filter((_, i) => i !== index), `Removed ${name}`);
}

// ---------- add panel ----------
function openPanel(open) {
  $('add-panel').hidden = !open;
  $('add-btn').style.visibility = open ? 'hidden' : '';
  $('add-btn').setAttribute('aria-expanded', String(open));
  if (open) $('pkg-name').focus();
  else {
    $('pkg-name').value = '';
    $('pkg-link').value = '';
    setDetect('', '');
    $('add-btn').focus();
  }
}

function setDetect(text, kind) {
  const d = $('detect');
  d.textContent = text;
  d.className = 'detect' + (kind ? ' ' + kind : '');
}

function previewInput() {
  const raw = $('pkg-link').value.trim();
  if (!raw) return setDetect('', '');
  const r = window.PackageResolver.resolveInput(raw);
  if (r.type === 'tracking' && r.url) setDetect(`${r.carrier} tracking number`, 'ok');
  else if (r.type === 'tracking') setDetect(`Looks like ${r.carrier}, but it has no tracking page. Paste the full link instead.`, 'warn');
  else if (r.type === 'url') {
    const { stamp } = describeLink(r.url);
    const known = { UPS: 'UPS', FedEx: 'FedEx', USPS: 'USPS', DHL: 'DHL', OnTrac: 'OnTrac', Amzn: 'Amazon' }[stamp];
    setDetect(known ? `${known} tracking link` : 'Tracking link', 'ok');
  }
  else setDetect("Not a recognized tracking number. It will be saved as typed.", 'warn');
}

async function savePackage(e) {
  e.preventDefault();
  const name = $('pkg-name').value.trim();
  const raw = $('pkg-link').value.trim();
  if (!name) { $('pkg-name').focus(); return toast('Add a name for the package.'); }
  if (!raw) { $('pkg-link').focus(); return toast('Add a tracking number or link.'); }

  const r = window.PackageResolver.resolveInput(raw);
  const link = r.type === 'tracking' ? (r.url || raw) : r.type === 'url' ? r.url : raw;

  $('save-btn').disabled = true;
  const ok = await commit([...packages, { name, link }], `Saved ${name}`);
  $('save-btn').disabled = false;
  if (ok) openPanel(false);
}

// ---------- wiring ----------
$('add-btn').addEventListener('click', () => openPanel(true));
$('cancel-btn').addEventListener('click', () => openPanel(false));
$('add-panel').addEventListener('submit', savePackage);
$('add-panel').addEventListener('keydown', (e) => { if (e.key === 'Escape') openPanel(false); });
$('pkg-link').addEventListener('input', previewInput);

$('copy-btn').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(listUrl()); toast('Link copied'); }
  catch { toast('Copy failed. Select the link and copy it by hand.'); }
});

$('forget').addEventListener('click', () => {
  localStorage.removeItem(LS_KEY);
  history.replaceState(null, '', location.pathname);
  location.reload();
});

// ---------- bookmarklet ----------
function bookmarkletCode() {
  const base = `${location.origin}${location.pathname}#h=${hash}&add=`;
  return `javascript:void(window.open('${base}'+encodeURIComponent(location.href)))`;
}
function setupForDevice() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const touch = ios || /Android/.test(ua) || matchMedia('(pointer: coarse)').matches;
  const safari = /Safari/.test(ua) && !/Chrome|CriOS|Chromium|Edg|Android|Firefox|FxiOS/.test(ua);
  $('bm-desktop').hidden = touch;
  $('bm-touch').hidden = !touch;
  $('bar-name').textContent = safari ? 'Favorites bar' : 'bookmarks bar';
  $('touch-note').textContent = ios
    ? 'To use it, open your bookmarks and tap Add to Packages. If you already set it up in Safari on a Mac, iCloud may have synced it here.'
    : 'To use it, type Add to Packages in the address bar and tap the bookmark when it appears.';
}
setupForDevice();

$('bookmarklet').addEventListener('click', (e) => {
  e.preventDefault();
  toast(`Drag this button to your ${$('bar-name').textContent}.`);
});
$('copy-bm').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(bookmarkletCode()); toast('Bookmark code copied'); }
  catch { toast('Copy failed. Try again.'); }
});

// ---------- Turnstile + create list ----------
let tsToken = null;
function renderTurnstile() {
  if (!window.turnstile) { setTimeout(renderTurnstile, 200); return; }
  window.turnstile.render('#ts-widget', {
    sitekey: TURNSTILE_SITE_KEY,
    theme: 'light',
    callback: (token) => { tsToken = token; $('claim-btn').disabled = false; },
    'expired-callback': () => { tsToken = null; $('claim-btn').disabled = true; },
  });
}

$('claim-btn').addEventListener('click', async () => {
  if (!tsToken) return;
  $('claim-btn').disabled = true;
  try {
    const { hash: h } = await apiClaim(tsToken);
    hash = h;
    localStorage.setItem(LS_KEY, hash);
    setUrlHash(hash);
    packages = [];
    showApp();
  } catch (err) {
    toast(`List not created: ${err.message}. Try again.`);
    if (window.turnstile) window.turnstile.reset('#ts-widget');
  }
});

// ---------- boot ----------
function showGate() {
  $('gate').hidden = false;
  $('app').hidden = true;
  document.title = 'Packages';
  renderTurnstile();
}
function showApp() {
  $('gate').hidden = true;
  $('app').hidden = false;
  $('key-url').textContent = listUrl();
  $('bookmarklet').href = bookmarkletCode();
  renderList();
}

async function boot() {
  const incoming = addFromUrl();
  hash = hashFromUrl() || localStorage.getItem(LS_KEY);
  if (!hash) return showGate();

  localStorage.setItem(LS_KEY, hash);
  setUrlHash(hash);

  try {
    const doc = await apiGet(hash);
    if (doc === null) {
      localStorage.removeItem(LS_KEY);
      history.replaceState(null, '', location.pathname);
      toast("That list doesn't exist. Create a new one.");
      return showGate();
    }
    packages = Array.isArray(doc.packages) ? doc.packages : [];
  } catch (err) {
    toast(`${err.message[0].toUpperCase()}${err.message.slice(1)}. Reload to try again.`);
    packages = [];
  }
  showApp();

  if (incoming) {
    openPanel(true);
    $('pkg-link').value = incoming;
    previewInput();
    $('pkg-name').focus();
  }
}

boot();
