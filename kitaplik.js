const CATALOG_URL = '/kutuphane/katalog.json';
const BASE_URL = '/kutuphane/';
const MAX_CATALOG_BYTES = 1024 * 1024;
const MAX_PACKAGE_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 30000;
const active = new Set();
const validId = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(v);
function validate(data) {
  const ids = new Set();
  if (data.schemaVersion !== 1 || !Array.isArray(data.collections) ||
      !data.exams.every(e => validId(e.id))) throw Error('Katalog');
  data.collections = data.collections.filter(c => c.id !== 'trv001');
  for (const c of data.collections) {
    if (!validId(c.id) || ids.has(c.id) || !data.exams.some(e => e.id === c.exam) ||
        !/^#[a-f0-9]{6}$/i.test(c.color) || !Array.isArray(c.topics) ||
        ![c.subject,c.title,c.description,...c.topics].every(t => typeof t === 'string') ||
        !Number.isFinite(Date.parse(c.updated)) ||
        (c.family != null && c.family !== c.id) ||
        (c.code != null && c.code !== c.id.toUpperCase()) ||
        (c.videoTitle != null && typeof c.videoTitle !== 'string')) throw Error('Kayıt');
    ids.add(c.id);
    if (c.status === 'preview' && c.taskOnly !== true) continue;
    if ((c.code && (c.counts.questions < 1 || c.counts.notes !== 0 || c.counts.cards !== 0)) ||
        c.status !== 'published' || !Number.isSafeInteger(c.version) || c.version < 1 ||
        c.file !== `dosyalar/${c.id}/v${c.version}.balpy` ||
        !Number.isInteger(c.sizeBytes) || c.sizeBytes <= 0 || c.sizeBytes > MAX_PACKAGE_BYTES ||
        !/^[a-f0-9]{64}$/.test(c.sha256) ||
        ![c.counts.notes,c.counts.cards,c.counts.questions].every(n => Number.isSafeInteger(n) && n >= 0))
      throw Error('Paket');
    if (c.taskOnly === true &&
        (!['tyt', 'ayt'].includes(c.exam) || c.code != null ||
         Object.hasOwn(c, 'sample') || Object.hasOwn(c, 'supplementalGroups') ||
         !Number.isSafeInteger(c.counts.tasks) || c.counts.tasks < 1 ||
         c.counts.notes !== 0 || c.counts.cards !== 0 || c.counts.questions !== 0))
      throw Error('Görev paketi');
  }
  return data;
}

async function fetchBytes(url, limit, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let reader;
  try {
    const res = await fetch(url, { ...options, redirect: 'error', signal: controller.signal });
    if (res.status !== 200 || !res.body) throw Error('Dosya alınamadı.');
    if (Number(res.headers.get('Content-Length')) > limit) throw Error('Dosya boyutu sınırı aşıldı.');

    const bytes = new Uint8Array(limit);
    let length = 0;
    reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      // Sıkıştırılmış veya uzunluğu belirtilmemiş yanıtlar da aynı sınıra tabi.
      if (value.byteLength > limit - length) throw Error('Dosya boyutu sınırı aşıldı.');
      bytes.set(value, length);
      length += value.byteLength;
    }
    return bytes.subarray(0, length);
  } finally {
    clearTimeout(timer);
    controller.abort();
    reader?.releaseLock();
  }
}

const IS_MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const appLink = (id) => `com.balpy.app://open?v=1&kind=library&id=${encodeURIComponent(id)}`;

const state = { exam: 'all', subject: null, q: '', sort: 'new' };
let catalog = null;


const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id, cls = '') => `<svg class="i ${cls}"><use href="#i-${id}"/></svg>`;
const fmt = new Intl.NumberFormat('tr-TR');
const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

// "turev" yazan öğrenci "Türev"i bulsun: Türkçe küçük harf ve aksan katlama.
function fold(s) {
  return s.toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' }[c]));
}

function examName(id) {
  return catalog.exams.find((e) => e.id === id)?.name ?? id.toUpperCase();
}
function shortTitle(item) {
  if (item.videoTitle) return item.videoTitle;
  const i = item.title.indexOf('·');
  return i < 0 ? item.title : item.title.slice(i + 1).trim();
}
function sizeText(bytes) {
  return bytes >= 1e6 ? `${(bytes / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}
function countsHtml({ counts: c, taskOnly }, labels = false) {
  if (!c) return '<span>Hazırlanıyor</span>';
  if (taskOnly === true) return `<span>${icon('task')}${fmt.format(c.tasks)} görev</span>`;
  if (!c.notes && !c.cards) return `<span class="c-question">${icon('question')}${c.questions} soru</span>`;
  return `<span class="c-note" title="${c.notes} not">${icon('note')}${c.notes}${labels ? ' not' : ''}</span>`
    + `<span class="c-card" title="${c.cards} kart">${icon('card')}${c.cards}${labels ? ' kart' : ''}</span>`
    + `<span class="c-question" title="${c.questions} soru">${icon('question')}${c.questions}${labels ? ' soru' : ''}</span>`;
}
function buttonHtml(item, extra = '') {
  if (item.status !== 'published') return `<button class="btn btn--sm ${extra}" aria-label="${esc(item.title)} koleksiyonunu incele">İncele</button>`;
  if (item.code && !extra) return '<button class="btn btn--sm">İncele</button>';
  if (IS_MOBILE && catalog.appLinksEnabled === true) {
    return `<button class="btn btn--sm ${extra}" data-open-app="${item.id}">${icon('phone')}<span>Balpy'de aç</span></button>`;
  }
  if (item.code) return `<button class="btn btn--block" data-copy="${item.code}">Kodu kopyala · ${item.code}</button>`;
  return `<button class="btn btn--sm ${extra}" data-download="${item.id}" ${active.has(item.id) ? 'disabled' : ''}>${icon('download')}<span>${extra ? 'İndir · ' + sizeText(item.sizeBytes) : 'İndir'}</span></button>`;
}

/* ---------- Süzgeçler ---------- */

function visibleItems() {
  const q = fold(state.q.trim());
  const words = q.split(/\s+/);
  let items = catalog.collections.filter((c) =>
    (state.exam === 'all' || c.exam === state.exam)
    && (!state.subject || c.subject === state.subject)
    && (!q || words.every(word => fold([c.title, c.videoTitle, c.code, c.subject, c.description, ...c.topics].join(' ')).includes(word)) || (c.code && c.id === q.replace(/[\s-]+/g, ''))));
  const by = {
    new: (a, b) => b.updated.localeCompare(a.updated),
    az: (a, b) => shortTitle(a).localeCompare(shortTitle(b), 'tr'),
    questions: (a, b) => (b.counts?.questions ?? 0) - (a.counts?.questions ?? 0),
    tasks: (a, b) => (b.counts?.tasks ?? 0) - (a.counts?.tasks ?? 0),
  }[state.sort];
  return items.sort((a,b) => Number(b.status === 'published') - Number(a.status === 'published') || by(a,b));
}

function renderTabs() {
  const all = catalog.collections;
  const tabs = [{ id: 'all', name: 'Tümü', n: all.length }, ...catalog.exams.map((e) => ({ ...e, n: all.filter((c) => c.exam === e.id).length }))];
  $('#exam-tabs').innerHTML = tabs.map((t) =>
    `<button class="tab" aria-pressed="${state.exam === t.id}" data-exam="${t.id}">${esc(t.name)} <small>${t.n}</small></button>`).join('');
}

function renderSubjects() {
  const pool = catalog.collections.filter((c) => state.exam === 'all' || c.exam === state.exam);
  const subjects = [...new Set(pool.map((c) => c.subject))].sort((a, b) => a.localeCompare(b, 'tr'));
  if (state.subject && !subjects.includes(state.subject)) state.subject = null;
  $('#subject-chips').innerHTML = [`<button class="chip" aria-pressed="${!state.subject}" data-subject="">Bütün dersler</button>`]
    .concat(subjects.map((s) => `<button class="chip" aria-pressed="${state.subject === s}" data-subject="${esc(s)}">${esc(s)} <small>${pool.filter((c) => c.subject === s).length}</small></button>`))
    .join('');
}

function cardHtml(item, i) {
  const extra = item.topics.length - 3;
  return `<article class="col" style="--c:${esc(item.color)};animation-delay:${Math.min(i, 8) * 40}ms" data-open="${esc(item.id)}">
    <div class="col__top">${icon('folder')}<span class="col__meta">${item.code ? esc(item.code) + " · " : ""}${esc(examName(item.exam))} · ${esc(item.subject)}</span>${item.status === 'preview' ? '<span class="tag tag--new">Önizleme</span>' : ''}</div>
    <h3><a href="#k/${esc(item.id)}">${esc(shortTitle(item))}</a></h3>
    <p class="col__desc">${esc(item.description)}</p>
    <div class="topics">${item.topics.slice(0, 3).map((t) => `<span>${esc(t)}</span>`).join('')}${extra > 0 ? `<span>+${extra}</span>` : ''}</div>
    <div class="col__foot"><div class="counts">${countsHtml(item)}</div>${buttonHtml(item)}</div>
  </article>`;
}

let switchTimer;
function renderGrid({ animate = true } = {}) {
  const grid = $('#grid');
  const paint = () => {
    const items = visibleItems();
    const courses = items.filter(c => !c.code);
    const exercises = items.filter(c => c.code);
    const group = (title, entries) => entries.length
      ? `<section style="grid-column:1/-1" class="grid"><h3 style="grid-column:1/-1">${title}</h3>${entries.map(cardHtml).join('')}</section>`
      : '';
    grid.innerHTML = exercises.length
      ? group('Dersler', courses) + group('Alıştırmalar', exercises)
      : courses.map(cardHtml).join('');
    $('#empty').hidden = items.length > 0;
    $('#lib-count').textContent = `${items.length} koleksiyon`;
    grid.classList.remove('is-switching');
  };
  clearTimeout(switchTimer);
  if (!animate) return paint();
  // Süzgeç değişince içerik kısa gecikmeli solmayla gelir; sayfa kaymaz.
  grid.classList.add('is-switching');
  switchTimer = setTimeout(paint, 140);
}

function refreshLibrary(opts) {
  renderTabs();
  renderSubjects();
  renderGrid(opts);
}

/* ---------- Giriş ---------- */

function renderHero() {
  const all = catalog.collections;
  const ready = all.filter(c => c.status === 'published');
  const courses = ready.filter(c => !c.code);
  const latest = courses.find(c => c.featured) ?? courses.sort((a, b) => b.updated.localeCompare(a.updated))[0];
  const featured = $('#featured');
  if (latest) {
    featured.hidden = false;
    featured.innerHTML = `<a class="btn btn--block" href="#k/${latest.id}" data-open="${latest.id}">${icon('folder')}<span>${esc(latest.code ?? latest.title)} · ${esc(latest.videoTitle ?? 'İncele')}</span></a>`;
  }
  $('#stats').innerHTML = [
    [ready.length, 'hazır paket'],
    [all.length - ready.length, 'önizleme'],
    [catalog.exams.length, 'sınav'],
  ].map(([n, l]) => `<div><dt>${l}</dt><dd>${fmt.format(n)}</dd></div>`).join('');

  $('#hero-exams').innerHTML = catalog.exams.map((e) =>
    `<button class="chip" data-hero-exam="${e.id}">${esc(e.name)} <small>${all.filter((c) => c.exam === e.id).length}</small></button>`).join('');

  renderPhone();
}

function renderPhone() {
  const courses = catalog.collections.filter(c => !c.code);
  const picks = catalog.exams.map(e => courses.find(c => c.exam === e.id && c.status === 'published') ?? courses.find(c => c.exam === e.id)).filter(Boolean).slice(0, 4);
  const list = $('#phone-list');
  list.innerHTML = picks.map((c) => `<div class="pcard">
      <div class="pcard__top" style="color:${esc(c.color)}">${icon('folder')}<span class="pcard__meta">${esc(examName(c.exam))} · ${esc(c.subject)}</span></div>
      <h4>${esc(shortTitle(c))}</h4>
      <div class="pcard__row"><div class="counts">${countsHtml(c)}</div>
        <span class="pbtn">${c.status === 'published' ? 'İncele' : 'Yakında'}</span>
      </div></div>`).join('');
}



/* ---------- Ayrıntı ---------- */

function openDetail(id, { push = true } = {}) {
  const item = catalog.collections.find((c) => c.id === id);
  if (!item) return closeDetail();
  const code = item.code ? ` · ${esc(item.code)}` : '';
  const body = $('#detail-body');
  body.innerHTML = `
    <header class="sheet__head" style="--c:${esc(item.color)}">
      ${icon('folder', 'i-folder')}
      <div><h2 id="d-title">${esc(shortTitle(item))}</h2><p>${esc(examName(item.exam))} · ${esc(item.subject)}${code}</p></div>
      <button class="x" data-close aria-label="Kapat">${icon('x')}</button>
    </header>
    <div class="sheet__body">
      <p>${esc(item.description)}</p>
      <div class="counts counts--detail">${countsHtml(item, true)}</div>
      ${item.taskOnly === true ? '' : '<div data-samples hidden></div>'}
      <section ${item.topics.length ? "" : "hidden"}><h4>Konular</h4><ol class="tlist">${item.topics.map((t, i) => `<li><b>${i + 1}</b>${esc(t)}</li>`).join('')}</ol></section>
      ${item.code ? `<p>Balpy’de Kitaplık aramasına <strong>${esc(item.code)}</strong> yaz.</p>` : ''}
      ${item.status === 'published' ? `<p class="facts"><span>Sürüm <strong>${item.version}</strong></span><span>Boyut <strong>${sizeText(item.sizeBytes)}</strong></span><span>Güncelleme <strong>${dateFmt.format(new Date(item.updated))}</strong></span></p>` : ''}
    </div>
    <footer class="sheet__foot">
      ${item.status === 'preview' ? '<small>Bu önizlemenin dosyası henüz yayımlanmadı.</small>' :
        buttonHtml(item, 'btn--block').replace('btn--sm', '') +
        (item.code ? '<small>İçerik yalnızca uygulamada onay verdiğinde eklenir.</small>' : '<small>Balpy’de Kitaplık bölümünden ekle. Dosyadan aktar ayrı bir kopya oluşturur.</small>')}
    </footer>`;

  const samples = body.querySelector('[data-samples]');
  if (samples) window.balpyOrnekleri?.(samples, item);
  const dlg = $('#detail');
  if (!dlg.open) dlg.showModal();
  body.scrollTop = 0;
  if (push && location.hash !== `#k/${id}`) {
    if (location.hash.startsWith('#k/')) history.replaceState(history.state, '', `#k/${id}`);
    else history.pushState({ detail: id }, '', `#k/${id}`);
  }
}

// Pencere bağlantıyla açıldıysa geri gitmek siteden çıkarır; o zaman adres
// yalnız temizlenir.

function requestClose() {
  if (history.state?.detail) { history.back(); return; }
  history.replaceState(null, '', location.pathname + location.search);
  closeDetail();
}

function closeDetail() {
  const dlg = $('#detail');
  if (dlg.open) dlg.close();
}

/* ---------- İndirme ---------- */

function toast(html) {
  const t = $('#toast');
  // Açık pencere üst katmandadır; bildirim onun içine taşınmazsa arkada kalır.
  const dlg = $('#detail');
  (dlg.open ? dlg : document.body).append(t);
  t.innerHTML = html;
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3800);
}

function setButtons(id, update) {
  document.querySelectorAll(`[data-download="${CSS.escape(id)}"]`).forEach(update);
}

async function download(id) {
  const item = catalog.collections.find((c) => c.id === id);
  if (item?.status !== 'published' || active.has(id)) return;
  active.add(id);
  setButtons(id, b => {
    b.disabled = true;
    b.setAttribute('aria-busy', 'true');
    b.classList.add('is-loading');
    const label = b.querySelector('span') || b;
    b.dataset.before = label.textContent;
    label.textContent = 'İndiriliyor…';
  });
  try {
    const bytes = await fetchBytes(BASE_URL + item.file, item.sizeBytes);
    if (bytes.byteLength !== item.sizeBytes) throw Error('Dosya boyutu katalogla eşleşmedi.');
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('');
    if (hex !== item.sha256) throw Error('Dosya özeti katalogla eşleşmedi.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.download = `${id}.balpy`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(`${icon('check')}İndirme başlatıldı. Dosyayı Balpy ile açabilirsin.`);
  } catch {
    toast(`${icon('x')}Dosya alınamadı veya doğrulanamadı. Tekrar dene.`);
  } finally {
    active.delete(id);
    setButtons(id, b => {
      b.disabled = false;
      b.removeAttribute('aria-busy');
      b.classList.remove('is-loading');
      if (b.dataset.before) (b.querySelector('span') || b).textContent = b.dataset.before;
    });
  }
}

// Balpy kurulu değilse bağlantı hiçbir şey açmaz; sayfa hâlâ görünürse
// öğrenciye uygulamayı edinme yolu söylenir.
function openInApp(id) {
  let left = false;
  const onHide = () => { if (document.hidden) left = true; };
  document.addEventListener('visibilitychange', onHide);
  location.href = appLink(id);
  setTimeout(() => {
    document.removeEventListener('visibilitychange', onHide);
    if (!left && !document.hidden) {
      if (!$('#detail').open) openDetail(id);
      toast('Balpy açılmadıysa uygulamadaki Kitaplık aramasını kullan.');
    }
  }, 1600);
}

/* ---------- Olaylar ---------- */

function bind() {
  document.addEventListener('click', (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      const code = copy.dataset.copy;
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(() => toast('Kopyalandı. Balpy’de Kitaplık aramasına yapıştır.')).catch(() => toast(esc(code)));
      else toast(esc(code));
      return;
    }
    const app = e.target.closest('[data-open-app]');
    if (app) { e.preventDefault(); e.stopPropagation(); openInApp(app.dataset.openApp); return; }

    const dl = e.target.closest('[data-download]');
    if (dl) { e.preventDefault(); e.stopPropagation(); download(dl.dataset.download); return; }

    const tab = e.target.closest('[data-exam]');
    if (tab) { state.exam = tab.dataset.exam; state.subject = null; refreshLibrary(); document.querySelector('[data-exam="' + state.exam + '"]').focus({preventScroll:true}); return; }

    const sub = e.target.closest('[data-subject]');
    if (sub) { state.subject = sub.dataset.subject || null; renderSubjects(); renderGrid(); return; }

    const hx = e.target.closest('[data-hero-exam]');
    if (hx) { clearTimeout(typing); state.exam = hx.dataset.heroExam; state.subject = null; state.q = ''; $('#lib-search').value = ''; refreshLibrary({ animate: false }); $('#kitaplik').scrollIntoView(); return; }

    if (e.target.closest('[data-close]')) { requestClose(); return; }
    const open = e.target.closest('[data-open]');
    if (open) { e.preventDefault(); openDetail(open.dataset.open); }
  });

  $('#detail').addEventListener('click', (e) => { if (e.target.id === 'detail') requestClose(); });
  $('#detail').addEventListener('cancel', (e) => { e.preventDefault(); requestClose(); });
  window.addEventListener('hashchange', syncHash);

  let typing;
  $('#lib-search').addEventListener('input', (e) => {
    clearTimeout(typing);
    typing = setTimeout(() => { state.q = e.target.value; renderGrid(); }, 160);
  });
  $('#lib-sort').addEventListener('change', (e) => { state.sort = e.target.value; renderGrid(); });
  $('#hero-search').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(typing);
    const q = new FormData(e.target).get('q') || '';
    state.q = q; state.exam = 'all'; state.subject = null;
    $('#lib-search').value = q;
    refreshLibrary({ animate: false });
    $('#kitaplik').scrollIntoView();
  });
  $('#clear-filters').addEventListener('click', () => {
    clearTimeout(typing);
    Object.assign(state, { exam: 'all', subject: null, q: '' });
    $('#lib-search').value = '';
    refreshLibrary();
  });

  const nav = $('.nav');
  const onScroll = () => nav.classList.toggle('is-scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();


}

function syncHash() {
  const m = location.hash.match(/^#k\/([\w-]+)$/);
  if (!m) return closeDetail();
  const id = m[1].toLowerCase();
  // Eski ders bağlantısında iki bölümü de erişilebilir tut.
  if (['ayt-tarih', 'ayt-cografya'].includes(id) && !catalog.collections.some(c => c.id === id)) {
    const part = catalog.collections.find(c => c.id === id + '-1');
    if (part) {
      closeDetail();
      Object.assign(state, { exam: part.exam, subject: part.subject, q: '' });
      $('#lib-search').value = '';
      refreshLibrary({ animate: false });
      $('#kitaplik').scrollIntoView();
      return;
    }
  }
  // Dersin tamamı hazır olduğunda eski konu bağlantıları da çalışmaya devam eder.
  const course = new Map([
    ['ayt-matematik-turev', 'ayt-matematik'],
    ['tyt-matematik-problemler', 'tyt-matematik'],
    ['tyt-fizik-kuvvet-hareket', 'tyt-fizik'],
    ['ayt-fizik-elektrik', 'ayt-fizik'],
    ['tyt-kimya-atom', 'tyt-kimya'],
    ['ayt-kimya-denge', 'ayt-kimya'],
    ['tyt-biyoloji-hucre', 'tyt-biyoloji'],
    ['ayt-biyoloji-sinir-sistemi', 'ayt-biyoloji'],
  ]).get(id);
  openDetail(course ?? id, { push: false });
}

async function init() {
  try {
    const bytes = await fetchBytes(CATALOG_URL, MAX_CATALOG_BYTES, { cache: 'no-cache' });
    const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    catalog = validate(JSON.parse(json));
  } catch {
    $('#load-error').hidden = false;
    return;
  }
  bind();
  renderHero();
  refreshLibrary({ animate: false });
  syncHash();
}

init();
