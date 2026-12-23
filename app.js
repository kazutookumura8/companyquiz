// 企業研究クイズ 本体。問題は data/ の JSON を読むだけなので、問題の追加・修正でこのファイルを触る必要はない。
const KEY = 'companyquiz.v1';
const BLANK = '【　　】';
const KINDS = { single: '一問一答', multi: '一問多答', blank: '穴埋め' };
const LEVELS = { 1: '基本', 2: '標準', 3: '発展' };
const TARGETS = { all: 'すべて', review: '間違えた問題', new: 'まだ解いていない', star: '★をつけた問題' };
const ORDERS = { smart: 'おまかせ', weak: '間違えた問題を優先', new: '未回答を優先', random: 'ランダム' };
const COUNTS = [5, 10, 20, 0];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app'), tabs = $('#tabs'), toastEl = $('#toast'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pct = (c, n) => n ? Math.round(c / n * 100) : 0;
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };

/* ───────── 記録（端末の localStorage に保存） ───────── */
// rec[問題ID] = { n:回答数, c:正解数, w:不正解数, k:連続正解数, t:最後に答えた時刻 }
const fresh = () => ({ v: 1, rec: {}, stars: [], known: [], days: {}, count: 10, cfg: { decks: [], genres: [], kinds: [], levels: [], target: 'all', order: 'smart', count: 10 }, session: null, hideInstall: false });
let canSave = true;
let S = load();

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v === 1) { const f = fresh(); return { ...f, ...s, cfg: { ...f.cfg, ...s.cfg } }; }
  } catch { /* 壊れた記録・保存不可のときは新しく始める */ }
  return fresh();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); canSave = true; }
  catch { if (canSave) toast('この画面では記録を保存できません。プライベートブラウズを解除して開いてください。', 6000); canSave = false; }
}
addEventListener('storage', e => { if (e.key === KEY) S = load(); });

const isReview = id => { const r = S.rec[id]; return !!r && r.w > 0 && r.k < 2; };   // 間違えた問題は、2回続けて正解すると卒業
const isDone = id => { const r = S.rec[id]; return !!r && r.n > 0 && !isReview(id); };
const isStar = id => S.stars.includes(id);
function toggleStar(id) { S.stars = isStar(id) ? S.stars.filter(x => x !== id) : [...S.stars, id]; save(); }
function record(id, ok) {
  const r = S.rec[id] || { n: 0, c: 0, w: 0, k: 0, t: 0 };
  S.rec[id] = { n: r.n + 1, c: r.c + (ok ? 1 : 0), w: r.w + (ok ? 0 : 1), k: ok ? r.k + 1 : 0, t: Date.now() };
  const d = S.days[today()] || [0, 0];
  S.days[today()] = [d[0] + 1, d[1] + (ok ? 1 : 0)];
}

/* ───────── 問題データ ───────── */
let DB = null;   // { genres, decks:[{id,name,short,color,sources}], qs:[], byId:Map, images }
const kindOf = q => q.q.includes(BLANK) ? 'blank' : q.correct.length > 1 ? 'multi' : 'single';
const getJSON = async f => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${f} (${r.status})`); return r.json(); };

async function loadDB() {
  const [index, images] = await Promise.all([getJSON('data/companies.json'), getJSON('data/images.json')]);
  const files = await Promise.all(index.decks.map(d => getJSON('data/' + d.file)));
  const decks = index.decks.map((d, i) => ({ ...d, sources: files[i].sources || {} }));
  const qs = files.flatMap((f, i) => f.questions.map(q => ({ ...q, deck: decks[i].id, kind: kindOf(q), all: [...q.correct, ...q.wrong] })));
  return { genres: index.genres, decks, qs, images, byId: new Map(qs.map(q => [q.id, q])) };
}
const deckOf = id => DB.decks.find(d => d.id === id);
const genreOf = id => DB.genres.find(g => g.id === id) || { id, name: id, desc: '' };
const inDeck = id => DB.qs.filter(q => q.deck === id);
const genresIn = qs => DB.genres.filter(g => qs.some(q => q.genre === g.id));
function tally(qs) {
  let n = 0, c = 0, done = 0, review = 0;
  for (const q of qs) { const r = S.rec[q.id]; if (r) { n += r.n; c += r.c; } if (isDone(q.id)) done++; if (isReview(q.id)) review++; }
  return { n, c, done, review, total: qs.length };
}

/* ───────── 出題の選び方 ───────── */
function matching(cfg) {
  const has = (list, v) => !list.length || list.includes(v);
  return DB.qs.filter(q => has(cfg.decks, q.deck) && has(cfg.genres, q.genre) && has(cfg.kinds, q.kind) && has(cfg.levels, q.level)
    && (cfg.target === 'all' || (cfg.target === 'review' && isReview(q.id)) || (cfg.target === 'new' && !S.rec[q.id]) || (cfg.target === 'star' && isStar(q.id))));
}
function pick(qs, count, order) {
  const n = count || qs.length;
  const ids = shuffle(qs).map(q => q.id);
  const review = ids.filter(isReview).sort((a, b) => S.rec[a].t - S.rec[b].t);
  const unseen = ids.filter(id => !S.rec[id]);
  const done = ids.filter(isDone).sort((a, b) => S.rec[a].t - S.rec[b].t);
  let out;
  if (order === 'random') out = ids;
  else if (order === 'weak') out = [...review, ...unseen, ...done];
  else if (order === 'new') out = [...unseen, ...review, ...done];
  else { const k = Math.ceil(n * 0.3); out = [...review.slice(0, k), ...unseen, ...review.slice(k), ...done]; }   // おまかせ: 3割まで復習、残りは新しい問題
  return shuffle(out.slice(0, n));
}
function start(title, ids, again) {
  if (!ids.length) return toast('条件に合う問題がありません。');
  S.session = { title, again, i: 0, lit: [], items: ids.map(id => ({ id, order: shuffle([0, 1, 2, 3]), sel: null, ok: null })) };
  save();
  location.hash === '#/quiz' ? render() : location.hash = '#/quiz';
}
function startCfg(title, cfg) { start(title, pick(matching(cfg), cfg.count, cfg.order), { title, cfg }); }
const deckCfg = (deck, genre) => ({ decks: [deck], genres: genre ? [genre] : [], kinds: [], levels: [], target: 'all', order: 'smart', count: S.count });

/* ───────── 部品 ───────── */
const ICON = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
};
const top = (title, back, right = '') => `<header class="top">${back ? `<a class="back" href="${back}" aria-label="戻る">${ICON.back}</a>` : ''}<h1>${esc(title)}</h1>${right}</header>`;
const starBtn = id => `<button class="star" data-star="${esc(id)}" aria-pressed="${isStar(id)}" aria-label="★をつける">${ICON.star}</button>`;
const meter = (v, n) => `<span class="meter" aria-hidden="true"><i style="width:${pct(v, n)}%"></i></span>`;
const countSeg = v => `<div class="seg" role="group" aria-label="出題数">${COUNTS.map(n => `<button data-count="${n}" aria-pressed="${n === v}">${n ? n + '問' : '全部'}</button>`).join('')}</div>`;

// ジャンル＝1棟のビル、問題＝1つの窓。覚えた問題の窓に灯りがともる。
function skyline(deck, lit = []) {
  const all = inDeck(deck.id), gs = genresIn(all);
  if (!gs.length) return '';
  const cols = gs.length > 4 ? 3 : gs.length > 2 ? 6 : 12, W = 7, H = 6, G = 3;
  const bw = cols * W + (cols + 1) * G, gap = 6;
  const floors = Math.max(...gs.map(g => Math.ceil(all.filter(q => q.genre === g.id).length / cols)));
  const h = floors * (H + G) + G + 9, w = gs.length * bw + (gs.length - 1) * gap;
  const body = gs.map((g, i) => {
    const qs = all.filter(q => q.genre === g.id), f = Math.ceil(qs.length / cols), bh = f * (H + G) + G, x = i * (bw + gap);
    const win = qs.map((q, k) => {
      const on = isDone(q.id);
      return `<rect class="w${on ? ' on' : ''}${on && lit.includes(q.id) ? ' new' : ''}" x="${x + G + (k % cols) * (W + G)}" y="${h - (Math.floor(k / cols) + 1) * (H + G)}" width="${W}" height="${H}" rx=".8"/>`;
    }).join('');
    return `<rect class="b${i % 2 ? ' alt' : ''}" x="${x}" y="${h - bh}" width="${bw}" height="${bh}"/>${i % 3 === 1 ? `<rect class="b alt" x="${x + bw / 2 - 1}" y="${h - bh - 8}" width="2" height="8"/>` : ''}${win}`;
  }).join('');
  const t = tally(all);
  return `<svg class="sky" viewBox="0 0 ${w} ${h + 1}" role="img" aria-label="${t.total}問中${t.done}問を覚えました">${body}<path class="ground" d="M0 ${h + .5}H${w}"/></svg>`;
}
function sourceHTML(q) {
  const d = deckOf(q.deck), links = (q.src || []).map(k => d.sources[k]).filter(Boolean);
  if (!links.length && !q.asOf) return '';
  return `<p class="src">${q.asOf ? `${esc(q.asOf)}時点の情報です。<br>` : ''}${links.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">出典：${esc(s.title)}</a>`).join('<br>')}</p>`;
}
// 一問多答は、選択肢の外にも当てはまるものがあるのか（only なし）、これだけなのか（only: true）を伝える
const howMany = q => q.correct.length < 2 ? '' : `<p class="many">${q.only ? `当てはまるのは、この${q.correct.length}つだけです。` : `選択肢の中で当てはまるのは、この${q.correct.length}つです。`}</p>`;
const explainHTML = q => `<p class="ans">正解：${q.correct.map(esc).join('、')}</p>${howMany(q)}<p>${esc(q.exp)}</p>${q.tip ? `<div class="tip"><b>面接・ESのヒント</b>${esc(q.tip)}</div>` : ''}${sourceHTML(q)}`;
const coTag = q => `<small class="note">${esc(deckOf(q.deck).short)}・${esc(genreOf(q.genre).name)}</small><br>`;
const stateHTML = id => isReview(id) ? '<span class="state ng">要復習</span>' : isDone(id) ? '<span class="state ok">覚えた</span>' : '<span>未回答</span>';

let toastTimer;
function toast(msg, ms = 3500, btn) {
  toastEl.innerHTML = `<span>${esc(msg)}</span>${btn ? `<button>${esc(btn.label)}</button>` : ''}`;
  if (btn) $('button', toastEl).onclick = btn.run;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
}
function ask(msg, okLabel) {
  dlg.className = '';
  dlg.innerHTML = `<p>${esc(msg)}</p><div class="row"><button class="btn" value="">やめる</button><button class="btn danger" value="ok">${esc(okLabel)}</button></div>`;
  dlg.showModal();
  return new Promise(res => {
    $$('button', dlg).forEach(b => b.onclick = () => { dlg.close(); res(b.value === 'ok'); });
    dlg.addEventListener('cancel', () => res(false), { once: true });
  });
}
function zoom(src) {
  dlg.className = 'zoom';
  dlg.innerHTML = `<button aria-label="閉じる"><img src="${esc(src)}" alt="問題の写真（拡大）"></button>`;
  $('button', dlg).onclick = () => dlg.close();
  dlg.showModal();
}

/* ───────── 画面：ホーム ───────── */
const UA = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const isLINE = /\bLine\//i.test(UA);
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
let installEvent = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; if (route().name === '') render(); });

function installCard() {
  if (installed() || S.hideInstall) return '';
  if (isLINE) return `<section class="card"><h2>ブラウザで開いてください</h2><p class="note">LINEの中で開くと、記録が残らないことがあります。</p><a class="btn main" href="?openExternalBrowser=1">ブラウザで開く</a></section>`;
  if (!isIOS && !installEvent) return '';
  return `<section class="card"><h2>ホーム画面に追加して使う</h2>
    <p class="note">アプリのように開けて、記録も消えにくくなります。記録はブラウザ版と別に保存されるので、始める前の追加がおすすめです。</p>
    ${isIOS ? '<p class="note" style="margin-top:8px"><b>Safariの共有ボタン →「ホーム画面に追加」</b></p>' : ''}
    <div class="row">${installEvent ? '<button class="btn main" data-act="install">追加する</button>' : ''}<button class="btn" data-act="hide-install">閉じる</button></div></section>`;
}
function viewHome() {
  const d = S.days[today()], review = tally(DB.qs).review, s = S.session;
  const live = s && s.i < s.items.length && !s.end;
  app.innerHTML = top('企業研究クイズ', '', d ? `<p class="today">今日 ${d[0]}問<br>正解 ${d[1]}問</p>` : '')
    + (live ? `<section class="card lead"><div><b>${esc(s.title)}</b><span class="note">${s.i + 1}問目 / 全${s.items.length}問</span></div><a class="btn main" href="#/quiz">続きから</a></section>` : '')
    + (review ? `<section class="card lead"><div><b>間違えた問題 ${review}問</b><span class="note">2回続けて正解すると卒業です</span></div><button class="btn" data-act="review">復習する</button></section>` : '')
    + DB.decks.map(k => { const t = tally(inDeck(k.id)); return `<section class="deck" style="--c:${esc(k.color)}">
        <div class="head"><h2>${esc(k.name)}</h2><span class="num"><b>${t.done}</b> / ${t.total}問 覚えた</span></div>${skyline(k)}
        <div class="row"><button class="btn lamp" data-quick="${esc(k.id)}">${S.count ? S.count + '問' : '全問'}に挑戦</button><a class="btn ghost" href="#/deck/${esc(k.id)}">ジャンルを選ぶ</a></div></section>`; }).join('')
    + installCard()
    + '<p class="note">公開情報をもとに個人が作った学習用アプリです。各社とは関係ありません。面接の前に、最新の公式情報も確認してください。</p>';
}

/* ───────── 画面：会社ごと（ジャンル選択） ───────── */
function viewDeck(id) {
  const k = deckOf(id); if (!k) return go('#/');
  const all = inDeck(id), t = tally(all);
  app.innerHTML = top(k.name, '#/')
    + `<section class="deck" style="--c:${esc(k.color)}"><div class="head"><span class="num"><b>${t.done}</b> / ${t.total}問 覚えた</span><span class="num">正答率 ${t.n ? pct(t.c, t.n) + '%' : '―'}</span></div>${skyline(k)}
      <button class="btn lamp wide" data-quick="${esc(id)}">全ジャンルから出題</button></section>`
    + `<h2>1回の出題数</h2>${countSeg(S.count)}<h2>ジャンルを選んで出題</h2><ul class="genres" style="--c:${esc(k.color)}">`
    + genresIn(all).map(g => { const x = tally(all.filter(q => q.genre === g.id)); return `<li><button data-quick="${esc(id)}" data-genre="${esc(g.id)}"><span class="t"><b>${esc(g.name)}</b><span>${x.done} / ${x.total}問 覚えた</span></span><span class="d">${esc(g.desc)}</span>${meter(x.done, x.total)}</button></li>`; }).join('')
    + `</ul><p style="margin-top:14px"><a class="btn wide" href="#/list?deck=${esc(id)}">問題を1問ずつ選ぶ</a></p>`;
}

/* ───────── 画面：カスタム ───────── */
function chipGroup(key, title, opts, all = true) {
  const v = S.cfg[key], multi = Array.isArray(v);
  const on = o => multi ? v.includes(o) : v === o;
  return `<h2>${title}</h2><div class="chips" role="group" aria-label="${title}">${multi && all ? `<button class="chip" data-chip="${key}" data-all aria-pressed="${!v.length}">すべて</button>` : ''}${opts.map(([o, label]) => `<button class="chip" data-chip="${key}" data-v="${esc(o)}" aria-pressed="${on(o)}">${esc(label)}</button>`).join('')}</div>`;
}
function viewCustom() {
  const c = S.cfg, ds = c.decks.length ? c.decks : DB.decks.map(d => d.id);
  const gs = genresIn(DB.qs.filter(q => ds.includes(q.deck)));
  c.genres = c.genres.filter(g => gs.some(x => x.id === g));
  const m = matching(c).length, n = c.count ? Math.min(c.count, m) : m;
  const y = scrollY;
  app.innerHTML = top('カスタム出題') + '<p class="note">会社やジャンルを自由に混ぜて出題できます。設定は次回も残ります。</p>'
    + chipGroup('decks', '会社（複数選べます）', DB.decks.map(d => [d.id, d.name]))
    + chipGroup('genres', 'ジャンル（複数選べます）', gs.map(g => [g.id, g.name]))
    + chipGroup('target', '出題する問題', Object.entries(TARGETS))
    + chipGroup('order', '優先順位', Object.entries(ORDERS))
    + chipGroup('kinds', '問題の形式', Object.entries(KINDS))
    + chipGroup('levels', '難しさ', Object.entries(LEVELS).map(([k, v]) => [+k, v]))
    + `<h2>出題数</h2>${countSeg(c.count)}`
    + `<div class="dock"><div><button class="btn main wide" data-act="custom" ${m ? '' : 'disabled'}>${m ? `${n}問を始める（該当 ${m}問）` : '条件に合う問題がありません'}</button></div></div>`;
  app.classList.add('has-dock');
  scrollTo(0, y);
}

/* ───────── 画面：問題一覧 ───────── */
const L = { deck: '', genre: '', state: '', sel: new Set() };
function listItems() {
  return DB.qs.filter(q => (!L.deck || q.deck === L.deck) && (!L.genre || q.genre === L.genre)
    && (!L.state || (L.state === 'review' && isReview(q.id)) || (L.state === 'new' && !S.rec[q.id]) || (L.state === 'done' && isDone(q.id)) || (L.state === 'star' && isStar(q.id))));
}
function viewList(query) {
  if (query.has('deck')) { L.deck = query.get('deck'); L.genre = ''; L.state = ''; history.replaceState(null, '', '#/list'); }
  const gs = genresIn(DB.qs.filter(q => !L.deck || q.deck === L.deck));
  if (!gs.some(g => g.id === L.genre)) L.genre = '';
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  const qs = listItems(), shown = qs.filter(q => L.sel.has(q.id)).length;
  app.innerHTML = top('問題一覧') + `<div class="filters">
      <label>会社<select data-f="deck">${opt('', 'すべて', L.deck)}${DB.decks.map(d => opt(d.id, d.name, L.deck)).join('')}</select></label>
      <label>ジャンル<select data-f="genre">${opt('', 'すべて', L.genre)}${gs.map(g => opt(g.id, g.name, L.genre)).join('')}</select></label>
      <label>状態<select data-f="state">${[['', 'すべて'], ['review', '要復習'], ['new', '未回答'], ['done', '覚えた'], ['star', '★']].map(([v, l]) => opt(v, l, L.state)).join('')}</select></label></div>
    <div class="listbar"><span>${qs.length}問</span>${qs.length ? `<button class="link" data-act="sel-all">${shown === qs.length ? '選択を外す' : 'すべて選ぶ'}</button>` : ''}</div>`
    + (qs.length ? `<ul class="items">${qs.map(q => `<li><div class="item"><label><input type="checkbox" data-sel="${esc(q.id)}" ${L.sel.has(q.id) ? 'checked' : ''}><span>${esc(q.q)}<small>${esc(deckOf(q.deck).short)}・${esc(genreOf(q.genre).name)}・${KINDS[q.kind]}　${stateHTML(q.id)}</small></span></label>${starBtn(q.id)}</div>${S.rec[q.id] ? `<details class="more"><summary>正解と解説</summary><div class="explain">${explainHTML(q)}</div></details>` : ''}</li>`).join('')}</ul>`
      : '<p class="card note">この条件に当てはまる問題はありません。</p>')
    + '<div class="dock"><div><button class="btn main wide" data-act="list"></button></div></div>';
  app.classList.add('has-dock');
  listDock();
}
function listDock() { const b = $('[data-act="list"]'), n = L.sel.size; b.disabled = !n; b.textContent = n ? `選んだ${n}問を始める` : '解きたい問題を選んでください'; }

/* ───────── 画面：クイズ ───────── */
const qText = (q, fill) => esc(q.q).replace(BLANK, fill ? `<span class="hole fill">${esc(q.correct[0])}</span>` : '<span class="hole" role="img" aria-label="空らん">？</span>');
function photoHTML(q, open) {
  const m = q.image && DB.images[q.image]; if (!m) return '';
  // 作品名から答えが分かってしまうので、回答するまでは作者とライセンスだけを出す
  return `<figure class="photo"><button data-zoom="img/${esc(m.file)}" aria-label="写真を拡大"><img src="img/${esc(m.file)}" alt="${open ? esc(m.title) : '問題の写真'}"></button><figcaption>写真：${esc(m.author)} / ${esc(m.license)}${open ? `（<a href="${esc(m.page)}" target="_blank" rel="noopener noreferrer">元の写真</a>）` : ''}</figcaption></figure>`;
}
function current() {
  const s = S.session; if (!s) return null;
  while (s.i < s.items.length && !DB.byId.has(s.items[s.i].id)) s.items.splice(s.i, 1);   // 途中で削除された問題は飛ばす
  return s.items[s.i] || null;
}
function stepsHTML(s) {   // 30問までは1問ずつの目盛り、それ以上は1本の棒
  if (s.items.length > 30) return `<div class="steps" aria-hidden="true"><b style="width:${pct(s.i, s.items.length)}%"></b></div>`;
  return `<div class="steps" aria-hidden="true">${s.items.map((x, i) => `<i class="${x.ok === true ? 'ok' : x.ok === false ? 'ng' : i === s.i ? 'now' : ''}"></i>`).join('')}</div>`;
}
function viewQuiz() {
  const s = S.session, it = current();
  if (!s || s.end || !it) return go(s && s.items.length ? '#/result' : '#/');
  const q = DB.byId.get(it.id), k = deckOf(q.deck);
  it.sel ||= [];
  app.className = `quiz has-dock ${q.kind}`;
  app.innerHTML = `<div class="qtop"><a class="back" href="#/" aria-label="中断してホームへ">${ICON.close}</a>${stepsHTML(s)}<span class="count">${s.i + 1} / ${s.items.length}</span></div>
    <div class="meta" style="--c:${esc(k.color)}"><span class="co">${esc(k.name)}</span><span>${esc(genreOf(q.genre).name)}・${KINDS[q.kind]}・${LEVELS[q.level]}</span>${starBtn(q.id)}</div>
    ${photoHTML(q, it.ok !== null)}
    <h1 class="q" tabindex="-1">${qText(q, it.ok !== null)}</h1>
    ${q.kind === 'multi' ? `<p class="hint">当てはまる数は、問題によって違います。</p>` : ''}
    <div class="choices" role="group" aria-label="選択肢">${it.order.map((c, i) => `<button class="choice" data-c="${c}" ${q.kind === 'multi' ? `aria-pressed="${it.sel.includes(c)}"` : ''}><span class="m" aria-hidden="true">${i + 1}</span><span class="x">${esc(q.all[c])}</span><span class="r"></span></button>`).join('')}</div>
    <div id="judge" role="status" aria-live="polite"></div>
    <div class="dock"><div id="dock"></div></div>`;
  if (it.ok === null) quizDock(); else reveal(false);
  const nx = s.items[s.i + 1] && DB.byId.get(s.items[s.i + 1].id), nm = nx && nx.image && DB.images[nx.image];
  if (nm) new Image().src = 'img/' + nm.file;
}
function quizDock() {
  const it = current(), q = DB.byId.get(it.id), none = !it.sel.length;   // 正解の数は、解説まで見せない
  $('#dock').innerHTML = q.kind === 'multi'
    ? `<div class="row"><button class="btn" data-act="skip" style="flex:0 1 38%">わからない</button><button class="btn main" data-act="submit" ${none ? 'disabled' : ''}>${none ? '選んでください' : '回答する'}</button></div>`
    : '<button class="btn wide" data-act="skip">わからない</button>';
}
function choose(c) {
  const it = current(); if (!it || it.ok !== null) return;
  const q = DB.byId.get(it.id);
  if (q.kind !== 'multi') { it.sel = [c]; return answer(); }
  if (it.sel.includes(c)) it.sel = it.sel.filter(x => x !== c);
  else it.sel.push(c);
  save();
  $$('.choice').forEach(b => b.setAttribute('aria-pressed', it.sel.includes(+b.dataset.c)));
  quizDock();
}
function answer() {
  const s = S.session, it = current(), q = DB.byId.get(it.id), was = isDone(it.id);
  it.ok = it.sel.length === q.correct.length && it.sel.every(c => c < q.correct.length);   // all の先頭が正解なので番号だけで判定できる
  record(it.id, it.ok);
  if (!was && isDone(it.id)) s.lit.push(it.id);
  save();
  reveal(true);
}
function reveal(scroll) {
  const s = S.session, it = current(), q = DB.byId.get(it.id), n = q.correct.length;
  $$('.choice').forEach(b => {
    const c = +b.dataset.c, right = c < n, mine = it.sel.includes(c);
    b.disabled = true; b.removeAttribute('aria-pressed');
    b.classList.add(right ? 'ok' : mine ? 'ng' : 'off');
    if (right || mine) $('.m', b).textContent = right ? '○' : '×';
    $('.r', b).textContent = right ? (q.kind === 'multi' && it.sel.length && !mine ? 'これも正解' : '正解') : mine ? 'あなたの回答' : '';
  });
  const step = $$('.steps i')[s.i]; if (step) step.className = it.ok ? 'ok' : 'ng';
  $('.q').innerHTML = qText(q, true);
  const ph = $('.photo'); if (ph) { const t = document.createElement('div'); t.innerHTML = photoHTML(q, true); $('figcaption', ph).innerHTML = $('figcaption', t).innerHTML; $('img', ph).alt = DB.images[q.image].title; }
  let combo = 0; for (let i = s.i; i >= 0 && s.items[i].ok; i--) combo++;
  $('#judge').innerHTML = `<div class="judge"><p class="res ${it.ok ? 'ok' : 'ng'}">${it.ok ? (combo > 2 ? `正解！ ${combo}問連続` : '正解！') : it.sel.length ? '不正解' : '覚えるチャンスです'}</p>${explainHTML(q)}</div>`;
  $('#dock').innerHTML = `<button class="btn main wide" data-act="next">${s.i + 1 < s.items.length ? '次の問題へ' : '結果を見る'}</button>`;
  if (scroll) { const r = $('#judge').getBoundingClientRect(), room = innerHeight - 90; if (r.top + 150 > room || r.bottom > room) scrollBy({ top: Math.min(r.bottom - room, r.top - 70), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
}
function next() {
  const s = S.session; s.i++;
  if (s.i >= s.items.length) { s.end = true; save(); return location.replace('#/result'); }
  save(); viewQuiz(); scrollTo(0, 0); $('.q')?.focus({ preventScroll: true });
}

/* ───────── 画面：結果 ───────── */
function viewResult() {
  const s = S.session; if (!s || !s.end) return go('#/');
  const items = s.items.filter(x => DB.byId.has(x.id)), ok = items.filter(x => x.ok).length, bad = items.length - ok, p = pct(ok, items.length);
  const msg = p === 100 ? '全問正解です。この調子！' : p >= 80 ? 'しっかり身についています。' : p >= 50 ? 'あと一歩です。間違えた問題を見直しましょう。' : '解説を読んで、もう一度挑戦してみましょう。';
  const ds = DB.decks.filter(d => items.some(x => DB.byId.get(x.id).deck === d.id));
  app.innerHTML = top('結果', '#/') + `<div class="score"><p>${esc(s.title)}</p><p class="n" style="color:var(--ink)">${ok}<small> / ${items.length}問 正解</small></p><p>${msg}</p></div>`
    + ds.map(k => { const t = tally(inDeck(k.id)); return `<section class="deck" style="--c:${esc(k.color)};margin-top:14px"><div class="head"><h2>${esc(k.name)}</h2><span class="num"><b>${t.done}</b> / ${t.total}問 覚えた</span></div>${skyline(k, s.lit)}</section>`; }).join('')
    + (s.lit.length ? `<p class="note" style="text-align:center;margin-bottom:14px">新しく${s.lit.length}つの窓に灯りがともりました。</p>` : '')
    + `<div class="stack">${bad ? `<button class="btn main wide" data-act="retry-wrong">間違えた${bad}問をもう一度</button>` : ''}${s.again ? `<button class="btn ${bad ? '' : 'main'} wide" data-act="again">同じ条件で次の問題へ</button>` : ''}<a class="btn wide" href="#/">ホームへ</a></div>`
    + `<h2>今回の問題</h2><ul class="items">${items.map(x => { const q = DB.byId.get(x.id); return `<li><details class="result-item"><summary><span class="state ${x.ok ? 'ok' : 'ng'}">${x.ok ? '○ 正解' : '× 不正解'}</span><span>${coTag(q)}${esc(q.q)}</span></summary><div class="explain">${explainHTML(q)}</div></details></li>`; }).join('')}</ul>`;
}

/* ───────── 画面：成績 ───────── */
function viewStats() {
  const t = tally(DB.qs), worst = DB.qs.filter(q => isReview(q.id)).sort((a, b) => S.rec[b.id].w - S.rec[a.id].w || S.rec[a.id].t - S.rec[b.id].t);
  app.innerHTML = top('成績') + `<div class="tiles"><div class="tile"><span>正答率</span><b>${t.n ? pct(t.c, t.n) + '<small>%</small>' : '―'}</b></div><div class="tile"><span>回答した数</span><b>${t.n}<small>回</small></b></div><div class="tile"><span>覚えた問題</span><b>${t.done}<small> / ${t.total}</small></b></div></div>`
    + DB.decks.map(k => { const all = inDeck(k.id), x = tally(all); if (!x.n) return `<h2>${esc(k.name)}の正答率</h2><p class="card note">まだ解いていません。</p>`; return `<h2>${esc(k.name)}の正答率　${pct(x.c, x.n)}%</h2><div class="card acc" style="--c:${esc(k.color)}">${genresIn(all).map(g => { const y = tally(all.filter(q => q.genre === g.id)); return `<div><div class="t"><span>${esc(g.name)}</span><span>${y.n ? `${pct(y.c, y.n)}% <em>${y.n}回中${y.c}回</em>` : '<em>まだ解いていません</em>'}</span></div>${meter(y.c, y.n)}</div>`; }).join('')}</div>`; }).join('')
    + `<h2>間違えた問題 ${worst.length}問</h2>${worst.length ? `<ul class="items">${worst.slice(0, 5).map(q => `<li><details class="result-item"><summary><span class="state ng">×${S.rec[q.id].w}回</span><span>${coTag(q)}${esc(q.q)}</span></summary><div class="explain">${explainHTML(q)}</div></details></li>`).join('')}</ul><div class="stack" style="margin-top:12px"><button class="btn main wide" data-act="review">間違えた問題を復習する</button>${worst.length > 5 ? '<button class="btn wide" data-act="show-review">すべて見る</button>' : ''}</div>` : '<p class="card note">復習が必要な問題はありません。</p>'}`
    + `<h2>記録のバックアップ</h2><div class="card"><p class="note">記録はこの端末のブラウザに自動で保存されます。機種変更のときや、ブラウザの履歴・サイトデータを消す前に書き出してください。</p>
        <div class="row"><button class="btn" data-act="export-file">ファイルに保存</button><button class="btn" data-act="export-copy">コピーする</button></div>
        <details style="margin-top:12px"><summary>書き出した記録を読み込む</summary><div class="stack" style="margin-top:10px"><textarea id="imp" aria-label="書き出した記録" placeholder="コピーした記録をここに貼り付け"></textarea><div class="row"><label class="btn">ファイルを選ぶ<input id="impfile" type="file" accept=".json,application/json,text/plain" hidden></label><button class="btn main" data-act="import">読み込む</button></div></div></details></div>`
    + `<h2>そのほか</h2><div class="stack"><button class="btn wide" data-act="update">問題の更新を確認</button><a class="btn wide" href="#/credits">写真と出典について</a><button class="btn danger wide" data-act="reset">記録をすべて消す</button></div>`;
}
function viewCredits() {
  const used = new Set(DB.qs.map(q => q.image).filter(Boolean));
  app.innerHTML = top('写真と出典について', '#/stats') + `<p class="note">問題は各社の公式サイトと決算短信をもとに作成しました。出典は各問題の解説にあります。写真は Wikimedia Commons で公開されているものを、サイズだけ縮小して使っています。</p><ul class="credits" style="margin-top:14px">${Object.entries(DB.images).filter(([k]) => used.has(k)).map(([, m]) => `<li><a href="${esc(m.page)}" target="_blank" rel="noopener noreferrer">${esc(m.title)}</a><br>${esc(m.author)} / ${m.licenseUrl ? `<a href="${esc(m.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(m.license)}</a>` : esc(m.license)}</li>`).join('')}</ul>`;
}

/* ───────── 記録の書き出し・読み込み ───────── */
const backup = () => JSON.stringify({ app: 'companyquiz', v: 1, date: today(), rec: S.rec, stars: S.stars, days: S.days });
function restore(text) {
  let b; try { b = JSON.parse(text); } catch { return toast('記録を読み取れませんでした。全文が貼り付けられているか確認してください。', 5000); }
  if (!b || b.app !== 'companyquiz' || typeof b.rec !== 'object' || !b.rec) return toast('このアプリの記録ではないようです。', 5000);
  const num = v => Number.isFinite(v) && v >= 0 ? v : 0;
  let n = 0;
  for (const [id, r] of Object.entries(b.rec)) {   // 今の記録と比べて、回答数が多いほうを残す
    if (!r || !(num(r.n) > (S.rec[id]?.n || 0))) continue;
    S.rec[id] = { n: num(r.n), c: num(r.c), w: num(r.w), k: num(r.k), t: num(r.t) }; n++;
  }
  S.stars = [...new Set([...S.stars, ...(Array.isArray(b.stars) ? b.stars.filter(x => typeof x === 'string') : [])])];
  for (const [d, v] of Object.entries(b.days || {})) if (Array.isArray(v) && num(v[0]) > (S.days[d]?.[0] || 0)) S.days[d] = [num(v[0]), num(v[1])];
  save(); render(); toast(`${n}問分の記録を読み込みました。`);
}

/* ───────── 操作 ───────── */
const acts = {
  install: async () => { const e = installEvent; installEvent = null; await e.prompt(); render(); },
  'hide-install': () => { S.hideInstall = true; save(); render(); },
  review: () => startCfg('間違えた問題の復習', { ...fresh().cfg, target: 'review', order: 'weak', count: S.count }),
  custom: () => startCfg('カスタム出題', structuredClone(S.cfg)),
  list: () => { const ids = DB.qs.map(q => q.id).filter(id => L.sel.has(id)); L.sel.clear(); start('選んだ問題', shuffle(ids)); },
  'sel-all': () => { const ids = listItems().map(q => q.id), all = ids.every(id => L.sel.has(id)); ids.forEach(id => all ? L.sel.delete(id) : L.sel.add(id)); const y = scrollY; render(); scrollTo(0, y); },
  'show-review': () => { Object.assign(L, { deck: '', genre: '', state: 'review' }); go('#/list'); },
  skip: () => { current().sel = []; answer(); },
  submit: () => answer(),
  next,
  'retry-wrong': () => { const s = S.session; start(s.title.replace(/（.*）$/, '') + '（もう一度）', shuffle(s.items.filter(x => !x.ok && DB.byId.has(x.id)).map(x => x.id)), s.again); },
  again: () => { const a = S.session.again; startCfg(a.title, a.cfg); },
  'export-copy': async () => { try { await navigator.clipboard.writeText(backup()); toast('記録をコピーしました。メモなどに貼り付けて保管してください。', 5000); } catch { toast('コピーできませんでした。「ファイルに保存」を使ってください。', 5000); } },
  'export-file': () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([backup()], { type: 'application/json' })); a.download = `企業クイズの記録_${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); },
  import: () => restore($('#imp').value.trim()),
  update: async () => { const r = await checkUpdate(); if (r === false) toast('最新の状態です。'); if (r === null) toast('確認できませんでした。通信状況を確かめてください。'); },
  reset: async () => { if (await ask('回答の記録と★をすべて消します。元には戻せません。', '記録を消す')) { S = { ...fresh(), known: S.known, hideInstall: S.hideInstall }; save(); render(); scrollTo(0, 0); toast('記録を消しました。'); } },
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled || !DB) return;
  const d = b.dataset;
  if (d.act) acts[d.act]();
  else if (d.c !== undefined) choose(+d.c);
  else if (d.star) { toggleStar(d.star); b.setAttribute('aria-pressed', isStar(d.star)); }
  else if (d.zoom) zoom(d.zoom);
  else if (d.quick) { const k = deckOf(d.quick); startCfg(d.genre ? `${k.name}・${genreOf(d.genre).name}` : k.name, deckCfg(d.quick, d.genre)); }
  else if (d.count !== undefined) { if (route().name === 'custom') S.cfg.count = +d.count; else S.count = +d.count; save(); const y = scrollY; render(); scrollTo(0, y); }
  else if (d.chip) {
    const cur = S.cfg[d.chip], v = d.chip === 'levels' ? +d.v : d.v;
    S.cfg[d.chip] = !Array.isArray(cur) ? v : 'all' in d ? [] : cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
    save(); render(); $(`[data-chip="${d.chip}"]${'all' in d ? '[data-all]' : `[data-v="${d.v}"]`}`)?.focus({ preventScroll: true });
  }
});
document.addEventListener('change', async e => {
  const d = e.target.dataset;
  if (d.f) { L[d.f] = e.target.value; render(); }
  else if (d.sel) { e.target.checked ? L.sel.add(d.sel) : L.sel.delete(d.sel); listDock(); }
  else if (e.target.id === 'impfile' && e.target.files[0]) restore(await e.target.files[0].text());
});
document.addEventListener('keydown', e => {   // PCで使うとき: 1〜4で選択、Enterで次へ
  if (route().name !== 'quiz' || dlg.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-4]$/.test(e.key)) $$('.choice')[+e.key - 1]?.click();
  else if (e.key === 'Enter' && !e.target.closest('button, a')) $('#dock .main')?.click();
});

/* ───────── 画面の切り替え ───────── */
function route() { const [path, q = ''] = location.hash.replace(/^#\/?/, '').split('?'); const [name, ...rest] = path.split('/'); return { name, arg: decodeURIComponent(rest.join('/')), query: new URLSearchParams(q) }; }
function go(h) { if (location.hash === h) render(); else location.replace(h); }
let shownRoute = null;
function render() {
  if (!DB) return;
  const r = route();
  app.className = '';
  ({ '': viewHome, deck: () => viewDeck(r.arg), custom: viewCustom, list: () => viewList(r.query), quiz: viewQuiz, result: viewResult, stats: viewStats, credits: viewCredits }[r.name] || viewHome)();
  tabs.hidden = r.name === 'quiz';
  $$('a', tabs).forEach(a => a.getAttribute('href') === '#/' + r.name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const key = r.name + '/' + r.arg;
  if (key !== shownRoute) { shownRoute = key; scrollTo(0, 0); }
}
addEventListener('hashchange', () => { if (dlg.open) dlg.close(); render(); });

/* ───────── 更新の反映 ───────── */
// 起動時は必ず最新を取りに行く（sw.js）。開きっぱなしのときは、画面に戻ってきた時点で差分を調べて知らせる。
let baseline = null, checkedAt = Date.now();
async function signature() {
  const files = ['index.html', 'style.css', 'app.js', 'data/companies.json', 'data/images.json', ...DB.decks.map(d => 'data/' + d.file)];
  const texts = await Promise.all(files.map(async f => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.text(); }));
  return texts.join('\0');
}
async function checkUpdate() {
  checkedAt = Date.now();
  try {
    const sig = await signature();
    if (baseline === null || sig === baseline) { baseline = sig; return false; }
    toast('新しい内容があります。', 0, { label: '更新する', run: () => location.reload() });
    return true;
  } catch { return null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && DB && Date.now() - checkedAt > 5 * 60e3) checkUpdate(); });

async function boot() {
  try { DB = await loadDB(); }
  catch (e) {
    console.error(e);
    app.innerHTML = '<div class="boot"><p>問題を読み込めませんでした。<br>通信状況を確かめて、もう一度開いてください。</p><p style="margin-top:16px"><button class="btn main" id="retry">もう一度読み込む</button></p></div>';
    $('#retry').onclick = () => location.reload();
    return;
  }
  const isNew = S.known.length ? DB.qs.filter(q => !S.known.includes(q.id)).length : 0;
  S.known = DB.qs.map(q => q.id);
  save();
  render();
  if (isNew) toast(`新しい問題が${isNew}問追加されました。`, 5000);
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('オフライン機能を使えません', e));
  setTimeout(() => checkUpdate(), 1500);   // 比較の基準を作る
}
boot();
