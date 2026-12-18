// app.js — Package Tracker web app client.
// Talks to the Worker API. The space hash is the credential; we keep it in
// localStorage (so she doesn't re-paste) and reflect it in the URL fragment
// (so the link is shareable / bookmarkable). Detection reuses PackageResolver.

// IMPORTANT: set this to your deployed Turnstile SITE key (public, safe to ship).
const TURNSTILE_SITE_KEY = '0x4AAAAAAG2lSj5c7g_UcN3S';

// Your deployed Worker URL (no trailing slash). From `wrangler deploy` output.
const API = 'https://packagetrack.mehughes124.workers.dev';

const LS_KEY = 'packagetrack:hash';

let hash = null;
let packages = [];

// ---------- hash resolution ----------
function getHashFromUrl() {
  // We use the fragment (#h=...) so the hash is never sent to the server in
  // request logs and never leaks via Referer.
  const m = location.hash.match(/[#&]h=([A-Za-z0-9]+)/);
  return m ? m[1] : null;
}
function setUrlHash(h) {
  history.replaceState(null, '', `${location.pathname}#h=${h}`);
}

// ---------- API ----------
async function apiGet(h) {
  const r = await fetch(`${API}/api/d/${h}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`read failed (${r.status})`);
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
    throw new Error(e.error || `write failed (${r.status})`);
  }
  return r.json();
}
async function apiClaim(token) {
  const r = await fetch(`${API}/api/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || `claim failed (${r.status})`);
  }
  return r.json();
}

// ---------- UI helpers ----------
const $ = (id) => document.getElementById(id);
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2200);
}
function showGate() { $('gate').style.display = ''; $('app').style.display = 'none'; }
function showApp() { $('gate').style.display = 'none'; $('app').style.display = ''; }

// ---------- rendering ----------
function renderList() {
  const list = $('package-list');
  list.innerHTML = '';
  if (!packages.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = 'No packages yet. Add one below.';
    list.appendChild(e);
    return;
  }
  packages.forEach((pkg, index) => {
    const card = document.createElement('div');
    card.className = 'card';

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = pkg.name;

    const spacer = document.createElement('span');
    spacer.className = 'spacer';

    const link = document.createElement('a');
    link.className = 'track';
    link.textContent = 'Track';
    link.href = pkg.link;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';

    const trash = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    trash.setAttribute('viewBox', '0 0 24 24');
    trash.setAttribute('class', 'trash');
    trash.innerHTML = '<polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>';

    card.append(name, spacer, link, trash);
    list.appendChild(card);

    trash.addEventListener('click', () => confirmDelete(card, index));
  });
}

function confirmDelete(card, index) {
  card.innerHTML = '';
  const msg = document.createElement('span');
  msg.className = 'confirm';
  msg.textContent = 'Confirm delete?';
  const yes = document.createElement('span'); yes.className = 'yes'; yes.textContent = '\u2713';
  const no = document.createElement('span'); no.className = 'no'; no.textContent = '\u2715';
  msg.append(yes, no);
  card.appendChild(msg);
  yes.addEventListener('click', () => removePackage(index));
  no.addEventListener('click', renderList);
}

// ---------- mutations (persist to worker) ----------
async function persist() {
  try {
    await apiPut(hash, { packages });
  } catch (err) {
    toast('Save failed: ' + err.message);
    throw err;
  }
}
async function removePackage(index) {
  const prev = packages.slice();
  packages.splice(index, 1);
  renderList();
  try { await persist(); } catch { packages = prev; renderList(); }
}
async function addPackage(name, link) {
  const prev = packages.slice();
  packages.push({ name, link });
  renderList();
  try { await persist(); } catch { packages = prev; renderList(); }
}

// ---------- input resolution (reuses detect.js) ----------
function previewInput() {
  const raw = $('pkg-link').value.trim();
  const hint = $('hint');
  if (!raw) { hint.textContent = ''; return; }
  const r = window.PackageResolver.resolveInput(raw);
  if (r.type === 'tracking') {
    if (r.url) { hint.textContent = `Detected ${r.carrier} tracking number \u2713`; hint.style.color = 'var(--green)'; }
    else { hint.textContent = `Looks like a ${r.carrier} number, but no tracking page is known \u2014 paste a full URL for a working link.`; hint.style.color = 'var(--red)'; }
  } else if (r.type === 'url') {
    hint.textContent = 'Looks like a link \u2713'; hint.style.color = 'var(--green)';
  } else {
    hint.textContent = 'Not a recognized tracking number \u2014 will be saved as a plain link.'; hint.style.color = 'var(--red)';
  }
}

// ---------- wiring ----------
$('add-btn').addEventListener('click', () => $('form').classList.toggle('hidden'));
$('pkg-link').addEventListener('input', previewInput);

$('save-btn').addEventListener('click', async () => {
  const name = $('pkg-name').value.trim();
  const raw = $('pkg-link').value.trim();
  if (!name || !raw) { toast('Please fill in both fields.'); return; }

  const r = window.PackageResolver.resolveInput(raw);
  let link;
  if (r.type === 'tracking') link = r.url || raw;
  else if (r.type === 'url') link = r.url;
  else link = raw;

  await addPackage(name, link);
  $('pkg-name').value = '';
  $('pkg-link').value = '';
  $('hint').textContent = '';
  $('form').classList.add('hidden');
});

$('forget').addEventListener('click', (e) => {
  e.preventDefault();
  localStorage.removeItem(LS_KEY);
  location.hash = '';
  location.reload();
});

// ---------- Turnstile + claim ----------
let tsToken = null;
function onTurnstileReady() {
  if (!window.turnstile) { setTimeout(onTurnstileReady, 200); return; }
  window.turnstile.render('#ts-widget', {
    sitekey: TURNSTILE_SITE_KEY,
    callback: (token) => { tsToken = token; $('claim-btn').disabled = false; },
    'expired-callback': () => { tsToken = null; $('claim-btn').disabled = true; },
  });
}
$('claim-btn').addEventListener('click', async () => {
  if (!tsToken) return;
  $('claim-btn').disabled = true;
  try {
    const { hash: newHash } = await apiClaim(tsToken);
    hash = newHash;
    localStorage.setItem(LS_KEY, hash);
    setUrlHash(hash);
    packages = [];
    await boot(); // re-enter loaded state
  } catch (err) {
    toast('Claim failed: ' + err.message);
    $('claim-btn').disabled = false;
    if (window.turnstile) window.turnstile.reset('#ts-widget');
  }
});

// ---------- boot ----------
async function boot() {
  hash = getHashFromUrl() || localStorage.getItem(LS_KEY);

  if (!hash) {
    showGate();
    onTurnstileReady();
    return;
  }

  // We have a hash — make sure it's persisted both places and load data.
  localStorage.setItem(LS_KEY, hash);
  setUrlHash(hash);

  try {
    const doc = await apiGet(hash);
    if (doc === null) {
      // Hash doesn't exist (typo, deleted). Drop it and show the gate.
      toast('That space was not found.');
      localStorage.removeItem(LS_KEY);
      location.hash = '';
      showGate();
      onTurnstileReady();
      return;
    }
    packages = Array.isArray(doc.packages) ? doc.packages : [];
  } catch (err) {
    toast('Could not load: ' + err.message);
    packages = [];
  }

  const linkEl = $('space-link');
  const url = `${location.origin}${location.pathname}#h=${hash}`;
  linkEl.textContent = url;
  linkEl.href = url;

  showApp();
  renderList();
}

boot();
