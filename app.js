(function () {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LABELS = ['', 'Avoid', 'Poor', 'Weak', 'Meh', 'Okay', 'Decent', 'Good', 'Great', 'Excellent', 'Perfect'];
const DEFAULT_CATS = ['Coconut Water', 'Food', 'Drinks', 'Gear', 'Home', 'Other'];
const BUCKET = 'photos';
const CFG = window.APP_CONFIG || {};

/* ---------- pixel art + icons ---------- */
const PAL = { o: '#E8A200', y: '#FFD84D', w: '#FFF6C2', c: '#C9DAFF', e: '#5A6BFF', f: '#2B2FA0' };
const STAR = ['.....o.....', '....oyo....', '....oyo....', 'ooooyyyoooo', 'oywyyyyyyyo', '.oyyyyyyyo.', '..oyyyyyo..', '..oyyyyyo..', '.oyyoooyyo.', '.oyo...oyo.', '..o.....o..'];
const SPARK = ['..c..', '..c..', 'ccccc', '..c..', '..c..'];
function pixel(rows) {
  const h = rows.length, w = rows[0].length; let r = '';
  for (let y = 0; y < h; y++) { let x = 0; while (x < w) { const k = rows[y][x]; if (k === '.') { x++; continue } let n = 1; while (x + n < w && rows[y][x + n] === k) n++; r += `<rect x="${x}" y="${y}" width="${n}" height="1" fill="${PAL[k]}"/>`; x += n } }
  return `<svg viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${r}</svg>`;
}
function cloudRows() {
  const W = 80, H = 11, C = [[8, 8, 4], [17, 5.5, 5.5], [27, 6.5, 5], [36, 8, 4], [46, 5.5, 5.8], [56, 6.5, 5], [65, 7.5, 4.2], [73, 8, 3.6], [78, 9, 3]];
  const f = (x, y) => y >= H ? true : x < 0 || x >= W ? false : ((y >= 9 && x >= 2 && x <= 78) || C.some(([cx, cy, r]) => (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= r * r));
  const rows = []; for (let y = 0; y < H; y++) { let s = ''; for (let x = 0; x < W; x++) { s += !f(x, y) ? '.' : (f(x - 1, y) && f(x + 1, y) && f(x, y - 1)) ? 'f' : 'e' } rows.push(s) } return rows;
}
const CLOUDS = pixel(cloudRows());
const SKY = [[3, 9, 22, 0, 'S'], [92, 6, 22, .8, 'S'], [5, 27, 10, 1.4, 'K'], [91, 24, 10, .3, 'K'], [2, 46, 22, 1.1, 'S'], [93, 43, 11, 1.9, 'S'], [5, 63, 10, .6, 'K'], [91, 61, 33, 1.5, 'S'], [3, 80, 11, .2, 'S'], [94, 78, 10, 1, 'K'], [48, 3, 10, 1.7, 'K'], [22, 94, 15, .9, 'K']];
const skyInner = () => SKY.map(([l, t, s, d, k]) => `<span class="sk" style="left:${l}%;top:${t}%;width:${s}px;animation-delay:${d}s">${pixel(k === 'S' ? STAR : SPARK)}</span>`).join('');
const skyHTML = () => `<div class="sky" aria-hidden="true">${skyInner()}</div>`;
const cloudsHTML = () => `<div class="clouds" aria-hidden="true">${CLOUDS}</div>`;
const IC = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l6-5 4 3 3-2 3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>'
};
const ic = (n, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

/* ---------- state ---------- */
const sb = (window.supabase && CFG.supabaseUrl && CFG.supabaseKey)
  ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;
let user = null, currentUid = null;
let items = [], cats = [], filter = 'All', sort = 'new', q = '';
let draft = null, openId = null, lastCat = null, saving = false;
let loadState = 'loading'; // loading | ready | error
let authMode = 'in', authEmail = '', authBusy = false, lastLoad = 0, myErr = '';
// friends
let tab = 'mine';      // mine | feed | friends
let viewing = null;    // a friend's ratings being viewed: { id, username, items, state, err, lastLoad }
const freshFr = () => ({ list: [], username: null, state: 'idle', err: '', lastLoad: 0 }); // state: idle | loading | ready | error
let fr = freshFr(), frBusy = false, frNote = null, frInput = '', unameInput = '', rmAsk = null;
// feed: recent ratings from you + friends, kept fresh by Supabase Realtime
const FEED_MAX = 50;
const freshFeed = () => ({ list: [], state: 'idle', err: '', lastLoad: 0, signedAt: 0, fresh: new Set() });
let feed = freshFeed(), feedNew = 0, live = null, liveOn = false, socialAsked = 0;
const cur = () => viewing ? viewing.items : tab === 'feed' ? feed.list : items;

/* ---------- helpers ---------- */
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 3200) }
function friendly(e) {
  if (!navigator.onLine) return "You're offline. Try again when you're connected.";
  const m = (e && e.message) || String(e || '');
  if (/failed to fetch|networkerror|load failed/i.test(m)) return "Can't reach the server. Check your connection and try again.";
  return m || 'Something went wrong. Try again.';
}
const tier = n => { n = Math.floor(n); return n <= 4 ? 't-lo' : n <= 7 ? 't-mid' : 't-hi' };
// Scores can be whole (7) or "unnecessarily specific" (5.79). Show decimals only when there are some.
const fmtScore = n => Number.isInteger(n) ? String(n) : n.toFixed(2);
const scoreWord = n => LABELS[Math.floor(n)] || '';
const fmt = ts => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(ts).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
function ago(ts) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
  const d = Math.floor(h / 24); return d < 7 ? d + 'd ago' : fmt(ts);
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16) }));
function hl(name, needle) {
  if (!needle) return esc(name); const l = name.toLowerCase(); if (l.length !== name.length) return esc(name);
  let out = '', i = 0, j; while ((j = l.indexOf(needle, i)) >= 0) { out += esc(name.slice(i, j)) + '<mark>' + esc(name.slice(j, j + needle.length)) + '</mark>'; i = j + needle.length }
  return out + esc(name.slice(i));
}
function shrink(file, max = 1100) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h); URL.revokeObjectURL(u);
      c.toBlob(b => b ? res(b) : rej(new Error('encode')), 'image/jpeg', .82);
    };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('load')) }; im.src = u;
  });
}
const fromRow = r => ({ id: r.id, uid: r.user_id, name: r.name, cat: r.category, score: Number(r.score), notes: r.notes || '', photoPath: r.photo_path || null, photoUrl: null, created: Date.parse(r.created_at), updated: Date.parse(r.updated_at) });

/* ---------- local cache (instant first paint, read-only offline) ---------- */
const ckey = () => 'ra-cache-v1-' + currentUid;
function writeCache() { try { localStorage.setItem(ckey(), JSON.stringify({ items, cats })) } catch (_) { } }
function readCache() { try { const c = JSON.parse(localStorage.getItem(ckey())); if (c && Array.isArray(c.items)) return c } catch (_) { } return null }
function clearCache(uid) { try { localStorage.removeItem('ra-cache-v1-' + uid); localStorage.removeItem('ra-lastcat-' + uid) } catch (_) { } }

/* ---------- data ---------- */
async function signPhotos(list, ttl = 86400) {
  const paths = list.filter(i => i.photoPath).map(i => i.photoPath); if (!paths.length) return;
  try {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(paths, ttl); if (error) throw error;
    const m = new Map(data.map(d => [d.path, d.signedUrl]));
    list.forEach(i => { if (i.photoPath) i.photoUrl = m.get(i.photoPath) || null });
  } catch (_) { /* photos are optional; ratings still show */ }
}
async function seedCats() {
  cats = [...DEFAULT_CATS];
  try { await sb.from('categories').upsert(DEFAULT_CATS.map((name, i) => ({ user_id: currentUid, name, sort: i })), { onConflict: 'user_id,name', ignoreDuplicates: true }) } catch (_) { }
}
async function loadData() {
  if (!sb || !currentUid) return;
  const uid = currentUid;
  if (!items.length) loadState = 'loading';
  render();
  try {
    const [c, r] = await Promise.all([
      sb.from('categories').select('name,sort').order('sort').order('name'),
      // Friends' ratings are readable too now, so always ask for your own explicitly.
      sb.from('ratings').select('*').eq('user_id', uid).order('created_at', { ascending: false })
    ]);
    if (c.error) throw c.error; if (r.error) throw r.error;
    if (uid !== currentUid) return;
    cats = c.data.map(x => x.name);
    if (!cats.length) await seedCats();
    const list = r.data.map(fromRow);
    for (const i of list) if (!cats.includes(i.cat)) cats.push(i.cat);
    await signPhotos(list);
    if (uid !== currentUid) return;
    items = list; loadState = 'ready'; lastLoad = Date.now(); writeCache();
  } catch (e) {
    if (uid !== currentUid) return;
    if (items.length) { loadState = 'ready'; toast(friendly(e)) } else { loadState = 'error'; myErr = friendly(e) }
  }
  render();
}

/* ---------- friends: data ---------- */
const UNAME = /^[a-z0-9_]{3,20}$/;
const cleanName = s => String(s || '').trim().replace(/^@+/, '').toLowerCase();
async function loadSocial() {
  if (!sb || !currentUid) return;
  const uid = currentUid;
  if (fr.state !== 'ready') { fr.state = 'loading'; if (tab === 'friends') render() }
  try {
    const [p, f] = await Promise.all([
      sb.from('profiles').select('username').eq('id', uid).maybeSingle(),
      sb.rpc('my_friendships')
    ]);
    if (p.error) throw p.error; if (f.error) throw f.error;
    if (uid !== currentUid) return;
    fr.username = p.data?.username || null; fr.list = f.data || []; fr.state = 'ready'; fr.err = ''; fr.lastLoad = Date.now();
  } catch (e) {
    if (uid !== currentUid) return;
    if (fr.state !== 'ready') { fr.state = 'error'; fr.err = friendly(e) } else if (tab === 'friends') toast(friendly(e));
  }
  render();
}
async function saveUsername(inputId, msgId) {
  const el = $('#' + inputId), v = cleanName(el && el.value);
  const say = t => { const m = $('#' + msgId); if (m) { m.textContent = t; m.hidden = !t } };
  if (!UNAME.test(v)) return say('Use 3–20 characters: lowercase letters, numbers or _.');
  if (v === fr.username) return say('');
  if (frBusy) return; frBusy = true; say('');
  const btns = document.querySelectorAll('[data-act="setuname"]'); btns.forEach(b => b.disabled = true);
  try {
    const { error } = await sb.from('profiles').upsert({ id: currentUid, username: v }, { onConflict: 'id' });
    if (error) throw error;
    fr.username = v; unameInput = ''; toast('Username saved');
    if (el.id === 'unameEdit') el.value = v;
    frBusy = false; if (tab === 'friends' && !viewing) render();
  } catch (e) {
    say(e && e.code === '23505' ? 'That username is taken. Try another.' : friendly(e));
  } finally { frBusy = false; btns.forEach(b => b.disabled = false) }
}
async function sendRequest() {
  const v = cleanName(frInput);
  if (!v) { frNote = ['Enter a username.', 'err']; return render() }
  if (frBusy) return; frBusy = true; frNote = null; render();
  try {
    const { data, error } = await sb.rpc('send_friend_request', { p_username: v }); if (error) throw error;
    const M = {
      sent: [`Request sent to @${v}.`, 'ok'], accepted: [`You and @${v} are now friends.`, 'ok'],
      already_friends: [`You're already friends with @${v}.`, 'ok'], already_sent: [`You already sent @${v} a request.`, 'ok'],
      not_found: [`No one has the username @${v}. Check the spelling.`, 'err'], self: ["That's your own username.", 'err'],
      no_username: ['Pick your username first.', 'err'], too_many: ['You have lots of requests waiting. Cancel some first.', 'err']
    };
    frNote = M[data] || ['Done.', 'ok'];
    if (data === 'sent' || data === 'accepted') frInput = '';
  } catch (e) { frNote = [friendly(e), 'err'] }
  frBusy = false;
  await loadSocial();
}
async function frAct(fn, args, okMsg) {
  if (frBusy) return; frBusy = true; render();
  try { const { error } = await sb.rpc(fn, args); if (error) throw error; if (okMsg) toast(okMsg) }
  catch (e) { toast(friendly(e)) }
  frBusy = false; rmAsk = null;
  await loadSocial();
}
function openFriend(fid) {
  const f = fr.list.find(x => x.friend_id === fid && x.status === 'accepted'); if (!f) return;
  viewing = { id: fid, username: f.username, items: [], state: 'loading', err: '', lastLoad: 0 };
  filter = 'All'; q = ''; $('#q').value = ''; window.scrollTo(0, 0);
  render(); loadFriend();
}
async function loadFriend() {
  const v = viewing; if (!v || !sb) return;
  if (!v.items.length) v.state = 'loading';
  render();
  try {
    const r = await sb.from('ratings').select('*').eq('user_id', v.id).order('created_at', { ascending: false });
    if (r.error) throw r.error;
    const list = r.data.map(fromRow);
    await signPhotos(list, 3600); // short-lived links, so unfriending cuts off photos quickly
    if (viewing !== v) return;
    v.items = list; v.state = 'ready'; v.err = ''; v.lastLoad = Date.now();
  } catch (e) {
    if (viewing !== v) return;
    if (v.items.length) toast(friendly(e)); else { v.state = 'error'; v.err = friendly(e) }
  }
  render();
}

/* ---------- feed: data ---------- */
async function loadFeed() {
  if (!sb || !currentUid) return;
  const uid = currentUid;
  if (!feed.list.length) { feed.state = 'loading'; if (tab === 'feed') render() }
  try {
    // No user filter on purpose: the read rules return exactly your ratings + accepted friends'.
    const r = await sb.from('ratings').select('*').order('created_at', { ascending: false }).limit(FEED_MAX);
    if (r.error) throw r.error;
    if (uid !== currentUid) return;
    const list = r.data.map(fromRow);
    // Reuse photo links we already have so pictures don't reload every time the feed updates.
    const reuse = Date.now() - feed.signedAt < 30 * 60000;
    if (reuse) { const old = new Map(feed.list.filter(i => i.photoUrl).map(i => [i.photoPath, i.photoUrl])); list.forEach(i => { if (i.photoPath) i.photoUrl = old.get(i.photoPath) || null }) }
    await signPhotos(list.filter(i => i.photoPath && !i.photoUrl), 3600);
    if (uid !== currentUid) return;
    if (!reuse) feed.signedAt = Date.now();
    const before = new Set(feed.list.map(i => i.id));
    if (feed.state === 'ready' && before.size) feed.fresh = new Set(list.filter(i => !before.has(i.id)).map(i => i.id));
    feed.list = list; feed.state = 'ready'; feed.err = ''; feed.lastLoad = Date.now();
  } catch (e) {
    if (uid !== currentUid) return;
    if (feed.list.length) { if (tab === 'feed') toast(friendly(e)) } else { feed.state = 'error'; feed.err = friendly(e) }
  }
  render();
}
function feedPut(it) { // reflect your own save right away, without waiting for Realtime
  if (feed.state !== 'ready') return;
  feed.list = [it, ...feed.list.filter(x => x.id !== it.id)].sort((a, b) => b.created - a.created).slice(0, FEED_MAX);
}
function whoName(uid) {
  if (uid === currentUid) return 'You';
  const f = fr.list.find(x => x.friend_id === uid);
  if (f) return '@' + f.username;
  // A new friend we don't know the name of yet: refresh the friend list (at most every 10s).
  if (fr.state === 'ready' && Date.now() - socialAsked > 10000) { socialAsked = Date.now(); setTimeout(loadSocial, 0) }
  return 'A friend';
}

/* ---------- live updates (Supabase Realtime) ---------- */
// Realtime tells us *that* something changed; we then re-ask the database, so the
// read rules decide what we see. Bursts of changes are batched into one refresh.
const jobs = new Set(); let jobT = null;
function soon(fn) { jobs.add(fn); clearTimeout(jobT); jobT = setTimeout(() => { const l = [...jobs]; jobs.clear(); if (currentUid) l.forEach(f => f()) }, 400) }
function startLive() {
  stopLive(); if (!sb || !currentUid) return;
  live = sb.channel('live:' + currentUid)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ratings' }, onRatingChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, onFriendshipChange)
    .subscribe(status => { const on = status === 'SUBSCRIBED'; if (on !== liveOn) { liveOn = on; if (tab === 'feed') render() } });
}
function stopLive() {
  if (live && sb) sb.removeChannel(live);
  live = null; liveOn = false; clearTimeout(jobT); jobs.clear();
}
function onRatingChange(p) {
  if (p.eventType === 'DELETE') {
    // Deletes arrive with only the id (and go to everyone), so act only on ids we're showing.
    const id = p.old && p.old.id; if (!id) return;
    if (feed.list.some(i => i.id === id)) soon(loadFeed);
    if (items.some(i => i.id === id)) soon(loadData);
    if (viewing && viewing.items.some(i => i.id === id)) soon(loadFriend);
    return;
  }
  const row = p.new; if (!row || !row.user_id) return;
  const same = list => { const x = list.find(i => i.id === row.id); return x && x.updated === Date.parse(row.updated_at) };
  if (feed.state !== 'idle' && !same(feed.list)) soon(loadFeed);
  if (row.user_id === currentUid) { if (!same(items)) soon(loadData) } // e.g. rated on your other phone
  else {
    if (viewing && viewing.id === row.user_id) soon(loadFriend);
    if (p.eventType === 'INSERT' && tab !== 'feed') { feedNew++; render() }
  }
}
function onFriendshipChange(p) {
  if (p.eventType === 'DELETE' && !fr.list.some(f => f.id === (p.old && p.old.id))) return;
  soon(loadSocial); // live friend-request badge
  if (feed.state !== 'idle') soon(loadFeed); // new friend's ratings appear, removed friend's disappear
}

function switchTab(n) {
  if (n === tab && !viewing) return;
  tab = n; viewing = null; rmAsk = null; frNote = null;
  filter = 'All'; q = ''; $('#q').value = ''; window.scrollTo(0, 0);
  render();
  if (n === 'friends') loadSocial();
  if (n === 'feed') { feedNew = 0; render(); if (feed.state !== 'ready' || Date.now() - feed.lastLoad > 60000) loadFeed() }
}

/* ---------- list ---------- */
const needle = () => q.trim().toLowerCase();
function visible() {
  const n = needle();
  const l = cur().filter(i => (filter === 'All' || i.cat === filter) && (!n || i.name.toLowerCase().includes(n)));
  const s = { new: (a, b) => b.created - a.created, high: (a, b) => b.score - a.score || b.created - a.created, low: (a, b) => a.score - b.score || b.created - a.created, name: (a, b) => a.name.localeCompare(b.name) }[sort];
  return l.sort(s);
}
const EMPTY_MINE = 'Tap the button below to snap a product, name it, give it a score from 1 to 10 (or 5.79 if you’re feeling specific), and write your review.';
function render() {
  if (!currentUid) return;
  const pending = fr.list.filter(x => x.incoming).length;
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
  const bd = $('#reqBadge'); bd.textContent = pending; bd.hidden = !pending;
  $('#tabFriends').setAttribute('aria-label', pending ? `Friends, ${pending} new request${pending > 1 ? 's' : ''}` : 'Friends');
  const fb = $('#feedBadge'); fb.textContent = feedNew > 9 ? '9+' : feedNew; fb.hidden = !feedNew;
  $('#tabFeed').setAttribute('aria-label', feedNew ? `Feed, ${feedNew} new` : 'Feed');
  const showFriends = tab === 'friends' && !viewing, showFeed = tab === 'feed';
  $('#friendsView').hidden = !showFriends;
  $('#feedView').hidden = !showFeed;
  $('#ratingsView').hidden = showFriends || showFeed;
  $('#add').hidden = tab === 'friends';
  if (showFriends) return renderFriends();
  if (showFeed) return renderFeed();
  renderList();
}
function renderList() {
  const v = viewing, src = cur(), st = v ? v.state : loadState;
  $('#friendBar').hidden = !v;
  if (v) $('#friendTitle').textContent = `@${v.username}'s ratings`;
  $('#q').placeholder = v ? `Search @${v.username}'s ratings` : 'Search your ratings';
  $('#emptyMsg').textContent = v ? `@${v.username} hasn't rated anything yet. Check back later.` : EMPTY_MINE;
  const used = [...new Set(src.map(i => i.cat))];
  if (filter !== 'All' && !used.includes(filter)) filter = 'All';
  const n = needle(), has = src.length > 0, ready = st === 'ready';
  $('#chips').innerHTML = ['All', ...used].map(c => `<button class="chip" type="button" data-filter="${esc(c)}" aria-pressed="${c === filter}">${esc(c)}</button>`).join('');
  $('#chips').hidden = !has;
  $('#searchBox').hidden = !has;
  $('#qclear').hidden = !q;
  const l = visible();
  $('#shown').textContent = `${filter === 'All' ? (v ? 'Their ratings' : 'All ratings') : filter} (${l.length})`;
  $('#toolbar').hidden = !has || !l.length;
  $('#status').hidden = ready || has;
  $('#statusMsg').textContent = st === 'error' ? (v ? v.err : myErr) : v ? `Loading @${v.username}'s ratings…` : 'Loading your ratings…';
  $('#retry').hidden = st !== 'error';
  $('#empty').hidden = !(ready && !has);
  const nomatch = has && !l.length;
  $('#nomatch').hidden = !nomatch;
  if (nomatch) {
    $('#nomatchMsg').textContent = n ? `Nothing named "${q.trim()}"${filter !== 'All' ? ' in ' + filter : ''}.` : `No ratings in ${filter} yet.`;
    $('#nomatchBtn').textContent = n ? 'Clear search' : 'Show all';
  }
  $('#list').innerHTML = l.map(it => `<li><button class="card frame" type="button" data-open="${esc(it.id)}">
    <span class="thumb">${it.photoUrl ? `<img src="${esc(it.photoUrl)}" alt="" loading="lazy" decoding="async">` : pixel(STAR)}</span>
    <span style="min-width:0"><h3>${hl(it.name, n)}</h3><div class="meta">${esc(it.cat)} · ${fmt(it.created)}</div></span>
    <span class="score ${tier(it.score)}">${fmtScore(it.score)}<small>/10</small></span></button></li>`).join('');
}

/* ---------- feed: screen ---------- */
function feedCard(it) {
  const me = it.uid === currentUid;
  return `<li><button class="card frame${feed.fresh.has(it.id) ? ' fresh' : ''}" type="button" data-open="${esc(it.id)}">
    <span class="thumb">${it.photoUrl ? `<img src="${esc(it.photoUrl)}" alt="" loading="lazy" decoding="async">` : pixel(STAR)}</span>
    <span style="min-width:0"><span class="by${me ? ' me' : ''}">${esc(whoName(it.uid))}</span><h3>${esc(it.name)}</h3><div class="meta">${esc(it.cat)} · ${ago(it.created)}</div></span>
    <span class="score ${tier(it.score)}">${fmtScore(it.score)}<small>/10</small></span></button></li>`;
}
function renderFeed() {
  let h;
  if (feed.state === 'idle' || feed.state === 'loading') h = `<div class="status frame">Loading your feed…</div>`;
  else if (feed.state === 'error') h = `<div class="status frame"><span>${esc(feed.err)}</span><button class="btn" data-act="feedretry" type="button">Try again</button></div>`;
  else if (!feed.list.length) h = `<div class="empty frame"><span class="big">${pixel(STAR)}</span><h2>Your feed is empty</h2><p>New ratings from you and your friends show up here as they happen.</p><button class="btn" data-act="gofriends" type="button">Add friends</button></div>`;
  else {
    const lonely = fr.state === 'ready' && !fr.list.some(f => f.status === 'accepted');
    h = `<div class="toolbar"><h2>Recent ratings</h2>${liveOn ? '<span class="live">Live</span>' : ''}</div>`
      + (lonely ? `<div class="msg">Only your ratings so far. <button class="linkbtn" data-act="gofriends" type="button">Add friends</button> to see theirs here too.</div>` : '')
      + `<ul class="list">${feed.list.map(feedCard).join('')}</ul>`
      + (feed.list.length >= FEED_MAX ? `<p class="meta c">Showing the ${FEED_MAX} most recent ratings.</p>` : '');
    feed.fresh = new Set(); // highlight new arrivals once
  }
  $('#feedView').innerHTML = h;
}

/* ---------- friends: screen ---------- */
function renderFriends() {
  const box = $('#friendsView');
  const a = document.activeElement, keepId = a && box.contains(a) ? a.id : null, pos = keepId && a.selectionStart;
  const dis = frBusy ? ' disabled' : '';
  const say = (m, k) => m ? `<div class="msg ${k === 'ok' ? 'ok' : 'err'}" role="status">${esc(m)}</div>` : '';
  const nameInput = (id, val, ph) => `<input type="text" id="${id}" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="send" placeholder="${ph}" value="${esc(val)}">`;
  let h = '';
  if (fr.state === 'loading' || fr.state === 'idle') {
    h = `<div class="status frame">Loading your friends…</div>`;
  } else if (fr.state === 'error') {
    h = `<div class="status frame"><span>${esc(fr.err)}</span><button class="btn" data-act="frretry" type="button">Try again</button></div>`;
  } else if (!fr.username) {
    h = `<div class="empty frame"><span class="big">${pixel(STAR)}</span><h2>Pick a username</h2><p>Friends add you by your username. They'll see your ratings only after you accept them.</p></div>
      <div class="block frame"><label for="unameNew"><span>Your username</span><span class="opt">3–20 · a–z, 0–9, _</span></label>
        <div class="row">${nameInput('unameNew', unameInput, 'e.g. coco_fan')}<button class="btn violet" data-act="setuname" data-input="unameNew" data-msg="unameMsg" type="button"${dis}>Save</button></div>
        <div id="unameMsg" class="msg err" role="alert" hidden></div></div>`;
  } else {
    const inc = fr.list.filter(x => x.incoming);
    const friends = fr.list.filter(x => x.status === 'accepted').sort((x, y) => x.username.localeCompare(y.username));
    const sent = fr.list.filter(x => x.status === 'pending' && !x.incoming);
    h += `<div class="block frame"><div class="lbl"><span>Your username</span></div><div class="acct-email">@${esc(fr.username)}</div><p class="meta" style="margin:0">Share it so friends can add you. Change it under Account.</p></div>`;
    h += `<div class="block frame"><label for="frName">Add a friend</label>
      <div class="row">${nameInput('frName', frInput, '@username')}<button class="btn violet" data-act="frsend" type="button"${dis}>Send</button></div>
      ${frNote ? say(frNote[0], frNote[1]) : ''}</div>`;
    if (inc.length) h += `<h2 class="sec">Friend requests (${inc.length})</h2><ul class="list">${inc.map(f => `<li class="frow frame">
        <span class="who"><b>@${esc(f.username)}</b><span class="meta">Wants to be friends · ${fmt(f.created_at)}</span></span>
        <span class="acts"><button class="btn sm violet" data-act="fraccept" data-id="${esc(f.id)}" type="button"${dis}>Accept</button><button class="btn sm" data-act="frdecline" data-id="${esc(f.id)}" type="button"${dis}>Decline</button></span></li>`).join('')}</ul>`;
    h += `<h2 class="sec">Friends (${friends.length})</h2>`;
    h += friends.length ? `<ul class="list">${friends.map(f => rmAsk === f.id
      ? `<li class="frow frame ask"><span class="who"><b>Remove @${esc(f.username)}?</b><span class="meta">You'll stop seeing each other's ratings.</span></span>
         <span class="acts"><button class="btn sm" data-act="frrmno" type="button">Keep</button><button class="btn sm danger" data-act="frrmyes" data-id="${esc(f.id)}" type="button"${dis}>Remove</button></span></li>`
      : `<li class="frow frame"><button class="who open" data-friend="${esc(f.friend_id)}" type="button"><b>@${esc(f.username)}</b><span class="meta">See their ratings ›</span></button>
         <span class="acts"><button class="btn sm danger" data-act="frrm" data-id="${esc(f.id)}" type="button" aria-label="Remove @${esc(f.username)}">Remove</button></span></li>`).join('')}</ul>`
      : `<div class="empty frame"><span class="big">${pixel(SPARK)}</span><h2>No friends yet</h2><p>Add someone by their username, or share yours: @${esc(fr.username)}</p></div>`;
    if (sent.length) h += `<h2 class="sec">Sent requests (${sent.length})</h2><ul class="list">${sent.map(f => `<li class="frow frame">
        <span class="who"><b>@${esc(f.username)}</b><span class="meta">Waiting for them to accept</span></span>
        <span class="acts"><button class="btn sm" data-act="frcancel" data-id="${esc(f.id)}" type="button"${dis}>Cancel</button></span></li>`).join('')}</ul>`;
  }
  box.innerHTML = h;
  if (keepId) { const el = document.getElementById(keepId); if (el) { el.focus({ preventScroll: true }); try { if (pos != null) el.setSelectionRange(pos, pos) } catch (_) { } } }
}

/* ---------- sheets ---------- */
const corners = '<i></i><i></i><i></i><i></i>';
function showSheet(html) { const s = $('#sheet'); s.innerHTML = skyHTML() + cloudsHTML() + html; s.hidden = false; s.scrollTop = 0; document.documentElement.style.overflow = 'hidden' }
function closeSheet() {
  const s = $('#sheet'); if (draft && draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
  s.hidden = true; s.innerHTML = ''; draft = null; openId = null; document.documentElement.style.overflow = '';
  if (!$('#shell').hidden) $('#add').focus?.();
}
function openDetail(id) {
  const it = cur().find(i => i.id === id); if (!it) return; openId = id;
  const v = viewing, mine = !v && (!it.uid || it.uid === currentUid);
  const by = v ? '@' + v.username : mine ? '' : whoName(it.uid);
  showSheet(`<div class="sheet-in">
    <div class="sheet-bar frame"><button class="iconbtn" data-act="close" type="button" aria-label="Back">${ic('x')}</button><h2>${esc(it.cat)}</h2><span></span></div>
    ${it.photoUrl ? `<div class="pframe">${corners}<img class="d-photo" src="${esc(it.photoUrl)}" alt="Photo of ${esc(it.name)}"></div>` : ''}
    <div class="d-head frame"><h2>${esc(it.name)}</h2><div class="score ${tier(it.score)}">${fmtScore(it.score)}<small>/10</small></div></div>
    <div class="meta" style="margin:0 4px">${scoreWord(it.score)} · ${by ? `rated by ${esc(by)}` : 'rated'} ${fmt(it.created)}${it.updated - it.created > 60000 ? ' · edited ' + fmt(it.updated) : ''}</div>
    ${it.notes ? `<div class="notes frame">${esc(it.notes)}</div>` : '<div class="meta" style="margin:0 4px">No review written.</div>'}
    ${!mine ? '' : '<div class="actions" id="dActions"><button class="btn violet" data-act="edit" type="button">Edit</button><button class="btn danger" data-act="askdel" type="button">Delete</button></div>'}
  </div>`);
}
function openAccount() {
  showSheet(`<div class="sheet-in">
    <div class="sheet-bar frame"><button class="iconbtn" data-act="close" type="button" aria-label="Close">${ic('x')}</button><h2>Account</h2><span></span></div>
    <div class="block frame"><div class="lbl">Signed in as</div><div class="acct-email">${esc(user?.email || '')}</div></div>
    ${fr.state === 'ready' ? `<div class="block frame"><label for="unameEdit"><span>Username</span><span class="opt">3–20 · a–z, 0–9, _</span></label>
      <p class="meta" style="margin:0">${fr.username ? 'Friends add you by this name.' : 'Pick one so friends can add you.'}</p>
      <div class="row"><input type="text" id="unameEdit" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="e.g. coco_fan" value="${esc(fr.username || '')}"><button class="btn" data-act="setuname" data-input="unameEdit" data-msg="unameMsg2" type="button">Save</button></div>
      <div id="unameMsg2" class="msg err" role="alert" hidden></div></div>` : ''}
    <div class="block frame"><div class="lbl">Password</div><p class="meta" style="margin:0">We'll email you a link to choose a new one.</p><button class="btn" data-act="pwreset" type="button">Email me a reset link</button></div>
    <div class="block frame"><div class="lbl">Log out</div><p class="meta" style="margin:0">Your ratings stay saved to your account.</p><button class="btn danger" data-act="logout" type="button">Log out</button></div>
  </div>`);
}

/* ---------- form ---------- */
function openForm(it) {
  // draft.score is the whole number (1-10) from the buttons; draft.dec (1-99) is the dial, used only when draft.precise is on.
  if (it) { const whole = Math.floor(it.score), dec = Math.round((it.score - whole) * 100); draft = { ...it, score: whole, dec: dec || 50, precise: dec > 0, isNew: false, blob: null, previewUrl: null } }
  else draft = { id: newId(), name: '', cat: lastCat && cats.includes(lastCat) ? lastCat : cats[0], score: 0, dec: 50, precise: false, notes: '', photoPath: null, photoUrl: null, blob: null, previewUrl: null, isNew: true };
  showSheet(`<div class="sheet-in">
    <div class="sheet-bar frame"><button class="iconbtn" data-act="cancel" type="button" aria-label="Cancel">${ic('x')}</button><h2>${draft.isNew ? 'Rate something' : 'Edit rating'}</h2><span></span></div>
    <div class="pframe">${corners}<div class="photo" id="photoBox"></div></div>
    <div class="photo-btns"><button class="btn" data-act="camera" type="button">${ic('camera', 20)}Take photo</button><button class="btn" data-act="library" type="button">${ic('image', 20)}Choose photo</button></div>
    <input type="file" id="fCam" accept="image/*" capture="environment" hidden>
    <input type="file" id="fLib" accept="image/*" hidden>
    <div class="block frame"><label for="name">Product name</label><input type="text" id="name" maxlength="120" autocomplete="off" placeholder="e.g. Vita Coco Pure" value="${esc(draft.name)}"></div>
    <div class="block frame"><div class="lbl">Category</div><div id="catChips" class="chips wrap" role="radiogroup" aria-label="Category"></div>
      <div class="row" id="newCatRow" hidden><input type="text" id="newCat" maxlength="40" placeholder="New category name" autocomplete="off" aria-label="New category name"><button class="btn" data-act="addcat" type="button">Add</button></div></div>
    <div class="block frame"><div class="lbl"><span>Rate it</span><span id="rlabel"></span></div><div id="rate" class="rate" role="radiogroup" aria-label="Rating from 1 to 10"></div>
      <label class="check"><input type="checkbox" id="precise"${draft.precise ? ' checked' : ''}><span class="box" aria-hidden="true"></span><span>Be Unnecessarily Specific</span></label>
      <div id="dialWrap" class="dial-wrap"${draft.precise ? '' : ' hidden'}>${dialHTML()}</div></div>
    <div class="block frame"><label for="notes"><span>Add a note</span><span class="opt">(optional)</span></label><textarea id="notes" rows="5" maxlength="5000" placeholder="What did you think? Taste, quality, vibes…">${esc(draft.notes)}</textarea></div>
    <div class="savebar"><button class="save" id="save" data-act="save" type="button">${pixel(STAR)}<span id="saveLbl">Save</span>${pixel(STAR)}</button></div>
  </div>`);
  paintPhoto(); paintCats(); paintRate(); validate(); initDial();
  $('#precise').addEventListener('change', e => { draft.precise = e.target.checked; $('#dialWrap').hidden = !draft.precise; paintRate() });
  $('#name').addEventListener('input', e => { draft.name = e.target.value; validate() });
  $('#notes').addEventListener('input', e => { draft.notes = e.target.value });
  $('#newCat').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addCat() } });
  for (const id of ['fCam', 'fLib']) $('#' + id).addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !draft) return;
    try { const b = await shrink(f); if (!draft) return; draft.blob = b; if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl); draft.previewUrl = URL.createObjectURL(b); paintPhoto() }
    catch (err) { toast("Couldn't read that photo. Try another.") }
  });
  if (draft.isNew) $('#name').focus({ preventScroll: true });
}
function paintPhoto() {
  const b = $('#photoBox'); if (!b || !draft) return;
  const u = draft.previewUrl || draft.photoUrl;
  b.classList.toggle('has', !!u);
  b.innerHTML = u ? `<img src="${esc(u)}" alt="Product photo preview">` : '<span>No photo yet.<br>Take one or choose from your library.</span>';
}
function paintCats() {
  $('#catChips').innerHTML = cats.map(c => `<button class="chip" type="button" role="radio" aria-checked="${c === draft.cat}" data-cat="${esc(c)}">${esc(c)}</button>`).join('') + `<button class="chip" type="button" data-act="newcat">+ New</button>`;
}
function paintRate() {
  $('#rate').innerHTML = Array.from({ length: 10 }, (_, i) => `<button type="button" role="radio" aria-checked="${draft.score === i + 1}" aria-label="${i + 1}, ${LABELS[i + 1]}" data-score="${i + 1}">${i + 1}</button>`).join('');
  paintScoreLabel(); paintDial();
}
const draftScore = d => d.precise && d.score && d.score < 10 ? d.score + d.dec / 100 : d.score;
function paintScoreLabel() { const n = draftScore(draft); $('#rlabel').textContent = n ? `${fmtScore(n)}/10 · ${scoreWord(n)}` : 'Tap a number' }

/* ---------- "Be Unnecessarily Specific" dial: spin to pick .01-.99 ---------- */
const DIAL_N = 99, DIAL_R = 80; // 99 stops around one full turn; .01 at the top, going clockwise
const dialAngle = v => (v - 1) / DIAL_N * 360;
function dialHTML() {
  let ticks = '';
  for (let v = 1; v <= DIAL_N; v++) {
    const a = dialAngle(v) * Math.PI / 180, big = v % 10 === 0 || v === 1, r1 = big ? DIAL_R - 14 : DIAL_R - 8;
    ticks += `<line x1="${(100 + Math.sin(a) * r1).toFixed(1)}" y1="${(100 - Math.cos(a) * r1).toFixed(1)}" x2="${(100 + Math.sin(a) * DIAL_R).toFixed(1)}" y2="${(100 - Math.cos(a) * DIAL_R).toFixed(1)}" class="${big ? 'tk big' : 'tk'}"/>`;
  }
  return `<div class="dial" id="dial" role="slider" tabindex="0" aria-label="Decimal places" aria-valuemin="1" aria-valuemax="99">
    <svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="${DIAL_R + 10}" class="ring"/>${ticks}
      <g id="dialHand"><line x1="100" y1="100" x2="100" y2="${100 - DIAL_R + 18}" class="hand"/><circle cx="100" cy="${100 - DIAL_R + 18}" r="9" class="knob"/></g>
      <circle cx="100" cy="100" r="50" class="hub"/></svg>
    <div class="dial-val" id="dialVal"></div></div>
    <div class="dial-btns"><button class="btn" type="button" data-act="dialdown" aria-label="Down 0.01">−</button><span class="meta" id="dialHint">Spin the dial</span><button class="btn" type="button" data-act="dialup" aria-label="Up 0.01">+</button></div>`;
}
function setDial(v) { draft.dec = ((v - 1 + DIAL_N * 10) % DIAL_N) + 1; paintDial(); paintScoreLabel() }
function paintDial() {
  const d = $('#dial'); if (!d || !draft) return;
  const maxed = draft.score === 10; // 10 is the top of the scale, so no decimals past it
  d.classList.toggle('off', maxed); d.setAttribute('aria-disabled', maxed);
  d.setAttribute('aria-valuenow', draft.dec); d.setAttribute('aria-valuetext', '.' + String(draft.dec).padStart(2, '0'));
  $('#dialHand').setAttribute('transform', `rotate(${dialAngle(draft.dec)} 100 100)`);
  $('#dialVal').innerHTML = `<span><b>${maxed ? '10' : draft.score || '?'}</b>${maxed ? '' : '.' + String(draft.dec).padStart(2, '0')}</span>`;
  $('#dialHint').textContent = maxed ? '10 is already perfect' : draft.score ? 'Spin the dial' : 'Tap a number, then spin';
}
function initDial() {
  const d = $('#dial'); if (!d) return; let dragging = false;
  const pick = e => {
    const r = d.getBoundingClientRect(), x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    if (draft.score === 10) return;
    const deg = (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360;
    const v = Math.round(deg / 360 * DIAL_N) % DIAL_N + 1;
    if (v !== draft.dec) setDial(v);
  };
  d.addEventListener('pointerdown', e => { dragging = true; d.setPointerCapture(e.pointerId); pick(e) });
  d.addEventListener('pointermove', e => { if (dragging) pick(e) });
  for (const t of ['pointerup', 'pointercancel']) d.addEventListener(t, () => { dragging = false });
  d.addEventListener('keydown', e => {
    if (draft.score === 10) return;
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (step) { e.preventDefault(); setDial(draft.dec + step) }
  });
}
function validate() { const b = $('#save'); if (!b || !draft) return; b.disabled = saving || !(draft.name.trim() && draft.score && draft.cat) }
async function addCat() {
  const el = $('#newCat'), v = el.value.trim(); if (!v) return;
  const ex = cats.find(c => c.toLowerCase() === v.toLowerCase());
  if (!ex) {
    cats.push(v);
    sb.from('categories').insert({ name: v, sort: cats.length - 1 }).then(() => writeCache(), () => { }); // best effort; also derived from your ratings
  }
  draft.cat = ex || v; el.value = ''; $('#newCatRow').hidden = true; paintCats(); validate();
}
async function save() {
  if (!draft || saving || !draft.name.trim() || !draft.score) return;
  saving = true; validate(); $('#saveLbl').textContent = 'Saving…';
  try {
    const d = draft; let photoPath = d.photoPath || null;
    if (d.blob) {
      const path = `${currentUid}/${d.id}.jpg`;
      const up = await sb.storage.from(BUCKET).upload(path, d.blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
      if (up.error) throw up.error; photoPath = path;
    }
    const row = { name: d.name.trim(), category: d.cat, score: draftScore(d), notes: d.notes.trim(), photo_path: photoPath };
    const res = d.isNew ? await sb.from('ratings').insert({ id: d.id, ...row }).select().single()
      : await sb.from('ratings').update(row).eq('id', d.id).select().single();
    if (res.error) throw res.error;
    const it = fromRow(res.data);
    if (it.photoPath) { try { const s = await sb.storage.from(BUCKET).createSignedUrl(it.photoPath, 86400); it.photoUrl = s.data?.signedUrl || null } catch (_) { } }
    const i = items.findIndex(x => x.id === it.id); if (i >= 0) items[i] = it; else items.push(it);
    if (!cats.includes(it.cat)) cats.push(it.cat);
    feedPut(it);
    lastCat = it.cat; try { localStorage.setItem('ra-lastcat-' + currentUid, lastCat) } catch (_) { }
    loadState = 'ready'; writeCache();
    const wasNew = d.isNew; saving = false; closeSheet(); render(); toast(wasNew ? 'Saved' : 'Updated');
  } catch (e) {
    saving = false; toast(friendly(e)); const l = $('#saveLbl'); if (l) l.textContent = 'Save'; validate();
  }
}
async function remove() {
  const it = items.find(i => i.id === openId) || feed.list.find(i => i.id === openId && i.uid === currentUid); if (!it) return;
  try {
    const r = await sb.from('ratings').delete().eq('id', it.id); if (r.error) throw r.error;
    if (it.photoPath) sb.storage.from(BUCKET).remove([it.photoPath]).catch(() => { });
    items = items.filter(i => i.id !== it.id); feed.list = feed.list.filter(i => i.id !== it.id); writeCache(); closeSheet(); render(); toast('Deleted');
  } catch (e) { toast(friendly(e)) }
}

/* ---------- auth screens ---------- */
function showShell() { $('#auth').hidden = true; $('#shell').hidden = false }
function showAuth(mode = 'in', msg = null, kind = 'err') {
  authMode = mode; $('#shell').hidden = true; $('#auth').hidden = false;
  if ($('#sheet').hidden === false) closeSheet();
  renderAuth(msg, kind);
}
function renderAuth(msg, kind) {
  const m = authMode, tabs = m === 'in' || m === 'up';
  const title = m === 'forgot' ? 'Reset your password' : m === 'reset' ? 'Choose a new password' : '';
  const submit = { in: 'Log in', up: 'Create account', forgot: 'Email me a reset link', reset: 'Save new password' }[m];
  $('#auth').innerHTML = `<div class="authwrap">
    <div class="auth-brand"><span class="logo big">${pixel(STAR)}</span><h1>Rate My Coconut Water</h1><p class="meta c" style="margin:0">Your ratings, saved to your own account.</p></div>
    <form class="authcard frame" id="authForm" novalidate>
      ${tabs ? `<div class="tabs" role="group" aria-label="Log in or create account"><button type="button" class="chip" data-mode="in" aria-pressed="${m === 'in'}">Log in</button><button type="button" class="chip" data-mode="up" aria-pressed="${m === 'up'}">Create account</button></div>` : `<h2 class="auth-title">${title}</h2>`}
      ${m !== 'reset' ? `<div class="field"><label for="aemail">Email</label><input type="email" id="aemail" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required value="${esc(authEmail)}"></div>` : ''}
      ${m !== 'forgot' ? `<div class="field"><label for="apw"><span>${m === 'reset' ? 'New password' : 'Password'}</span>${m !== 'in' ? '<span class="opt">8+ characters</span>' : ''}</label><input type="password" id="apw" autocomplete="${m === 'in' ? 'current-password' : 'new-password'}" required><button type="button" class="linkbtn" id="togglePw" style="align-self:flex-start">Show password</button></div>` : ''}
      <div id="authMsg" role="alert" class="msg ${kind === 'ok' ? 'ok' : 'err'}" ${msg ? '' : 'hidden'}>${esc(msg || '')}</div>
      <button class="btn violet wide" id="authSubmit" type="submit">${submit}</button>
      <div class="auth-links">
        ${m === 'in' ? '<button type="button" class="linkbtn" data-mode="forgot">Forgot password?</button>' : ''}
        ${m === 'forgot' ? '<button type="button" class="linkbtn" data-mode="in">Back to log in</button>' : ''}
      </div>
    </form></div>`;
  const em = $('#aemail'); if (em) em.addEventListener('input', e => { authEmail = e.target.value });
}
function authMsg(text, kind = 'err') { const b = $('#authMsg'); if (!b) return; b.textContent = text; b.className = 'msg ' + (kind === 'ok' ? 'ok' : 'err'); b.hidden = !text }
function authError(e) {
  const m = (e && e.message) || '';
  if (!navigator.onLine) return "You're offline. Try again when you're connected.";
  if (/invalid login credentials/i.test(m)) return 'Email or password is incorrect.';
  if (/email not confirmed/i.test(m)) return 'Confirm your email first. Check your inbox for the link.';
  if (/already registered|already exists/i.test(m)) return 'That email already has an account. Try logging in.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'Too many tries. Wait a minute and try again.';
  if (/password/i.test(m) && /(short|least|weak|characters)/i.test(m)) return 'Use at least 8 characters for your password.';
  if (/valid email|invalid.*email/i.test(m)) return 'Enter a valid email address.';
  return friendly(e);
}
async function submitAuth(ev) {
  ev.preventDefault(); if (authBusy || !sb) return;
  const email = ($('#aemail')?.value || '').trim(), pw = $('#apw')?.value || '', m = authMode;
  if (m !== 'reset' && !email) return authMsg('Enter your email.');
  if (m !== 'forgot' && !pw) return authMsg(m === 'in' ? 'Enter your password.' : 'Choose a password.');
  if ((m === 'up' || m === 'reset') && pw.length < 8) return authMsg('Use at least 8 characters for your password.');
  authBusy = true; const btn = $('#authSubmit'); btn.disabled = true; authMsg('');
  const back = location.origin + location.pathname;
  try {
    if (m === 'in') {
      const { error } = await sb.auth.signInWithPassword({ email, password: pw }); if (error) throw error;
    } else if (m === 'up') {
      const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: back } }); if (error) throw error;
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) authMsg('That email already has an account. Try logging in.');
      else if (!data.session) authMsg('Check your email to confirm your account, then log in.', 'ok');
    } else if (m === 'forgot') {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: back }); if (error) throw error;
      authMsg('If that email has an account, a reset link is on its way.', 'ok');
    } else if (m === 'reset') {
      const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw error;
      toast('Password updated');
      const { data } = await sb.auth.getSession(); const u = data.session?.user;
      authMode = 'in';
      if (!u) showAuth('in'); else if (u.id === currentUid) { user = u; showShell(); render() } else enterApp(u);
    }
  } catch (e) { authMsg(authError(e)) }
  finally { authBusy = false; const b = $('#authSubmit'); if (b) b.disabled = false }
}

/* ---------- session ---------- */
function enterApp(u) {
  user = u; currentUid = u.id; authMode = 'in';
  try { lastCat = localStorage.getItem('ra-lastcat-' + currentUid) } catch (_) { lastCat = null }
  const c = readCache();
  if (c) { items = c.items; cats = c.cats?.length ? c.cats : [...DEFAULT_CATS]; loadState = 'ready' } else { items = []; cats = []; loadState = 'loading' }
  filter = 'All'; q = ''; $('#q').value = '';
  tab = 'mine'; viewing = null; fr = freshFr(); frNote = null; frInput = ''; unameInput = ''; rmAsk = null;
  feed = freshFeed(); feedNew = 0;
  showShell(); render(); loadData(); loadSocial(); loadFeed(); startLive();
}
function leaveApp() {
  if (currentUid) clearCache(currentUid);
  user = null; currentUid = null; items = []; cats = []; filter = 'All'; q = ''; loadState = 'loading';
  tab = 'mine'; viewing = null; fr = freshFr(); frNote = null; frInput = ''; unameInput = ''; rmAsk = null;
  stopLive(); feed = freshFeed(); feedNew = 0;
  $('#friendsView').innerHTML = ''; $('#feedView').innerHTML = '';
  if (!$('#sheet').hidden) closeSheet();
  $('#list').innerHTML = ''; $('#q').value = '';
}
async function logout() {
  try { await sb.auth.signOut() } catch (_) { }
  if (currentUid) { leaveApp(); showAuth('in') }
}

/* ---------- events ---------- */
function clearSearch() { q = ''; $('#q').value = ''; render() }
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.closest('#auth')) {
    if (t.dataset.mode) { authMode = t.dataset.mode; return renderAuth() }
    if (t.id === 'togglePw') { const p = $('#apw'); const show = p.type === 'password'; p.type = show ? 'text' : 'password'; t.textContent = show ? 'Hide password' : 'Show password'; return }
    return;
  }
  if (t.id === 'add') return openForm();
  if (t.id === 'acct') return openAccount();
  if (t.id === 'retry') return viewing ? loadFriend() : loadData();
  if (t.dataset.tab) return switchTab(t.dataset.tab);
  if (t.dataset.friend) return openFriend(t.dataset.friend);
  if (t.id === 'qclear') { clearSearch(); return $('#q').focus() }
  if (t.id === 'nomatchBtn') { if (needle()) clearSearch(); else { filter = 'All'; render() } return }
  if (t.dataset.filter) { filter = t.dataset.filter; return render() }
  if (t.dataset.open) return openDetail(t.dataset.open);
  if (t.dataset.cat && draft) { draft.cat = t.dataset.cat; paintCats(); return validate() }
  if (t.dataset.score && draft) { draft.score = +t.dataset.score; paintRate(); return validate() }
  switch (t.dataset.act) {
    case 'close': case 'cancel': return closeSheet();
    case 'save': return save();
    case 'camera': return $('#fCam').click();
    case 'library': return $('#fLib').click();
    case 'newcat': { $('#newCatRow').hidden = false; return $('#newCat').focus() }
    case 'addcat': return addCat();
    case 'dialup': if (draft && draft.score !== 10) setDial(draft.dec + 1); return;
    case 'dialdown': if (draft && draft.score !== 10) setDial(draft.dec - 1); return;
    case 'edit': { const it = items.find(i => i.id === openId) || feed.list.find(i => i.id === openId && i.uid === currentUid); return it && openForm(it) }
    case 'askdel': $('#dActions').innerHTML = '<span class="meta" style="flex-basis:100%">Delete this rating for good?</span><button class="btn" data-act="candel" type="button">Keep it</button><button class="btn danger" data-act="del" type="button">Delete</button>'; return;
    case 'candel': $('#dActions').innerHTML = '<button class="btn violet" data-act="edit" type="button">Edit</button><button class="btn danger" data-act="askdel" type="button">Delete</button>'; return;
    case 'del': return remove();
    case 'frback': return switchTab('friends');
    case 'frretry': return loadSocial();
    case 'feedretry': return loadFeed();
    case 'gofriends': return switchTab('friends');
    case 'setuname': return saveUsername(t.dataset.input, t.dataset.msg);
    case 'frsend': return sendRequest();
    case 'fraccept': return frAct('respond_friend_request', { p_id: t.dataset.id, p_accept: true }, 'Friend added');
    case 'frdecline': return frAct('respond_friend_request', { p_id: t.dataset.id, p_accept: false }, 'Request declined');
    case 'frcancel': return frAct('remove_friendship', { p_id: t.dataset.id }, 'Request cancelled');
    case 'frrm': rmAsk = t.dataset.id; return render();
    case 'frrmno': rmAsk = null; return render();
    case 'frrmyes': return frAct('remove_friendship', { p_id: t.dataset.id }, 'Friend removed');
    case 'logout': return logout();
    case 'pwreset': {
      t.disabled = true;
      try { const { error } = await sb.auth.resetPasswordForEmail(user.email, { redirectTo: location.origin + location.pathname }); if (error) throw error; toast('Reset link sent. Check your email.') }
      catch (err) { toast(authError(err)) } finally { t.disabled = false }
      return;
    }
  }
});
document.addEventListener('submit', e => { if (e.target.id === 'authForm') submitAuth(e) });
$('#q').addEventListener('input', e => { q = e.target.value; render() });
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur() });
$('#sort').addEventListener('change', e => { sort = e.target.value; try { localStorage.setItem('ra-sort', sort) } catch (_) { } render() });
document.addEventListener('error', e => { if (e.target.tagName === 'IMG' && e.target.closest('.thumb')) { const it = cur().find(i => i.photoUrl === e.target.getAttribute('src')); if (it) it.photoUrl = null; e.target.outerHTML = pixel(STAR) } }, true);
document.addEventListener('input', e => { if (e.target.id === 'frName') frInput = e.target.value; else if (e.target.id === 'unameNew') unameInput = e.target.value });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').hidden) return closeSheet();
  if (e.key !== 'Enter') return;
  const id = e.target.id;
  if (id === 'frName') { e.preventDefault(); sendRequest() }
  else if (id === 'unameNew' || id === 'unameEdit') { e.preventDefault(); saveUsername(id, id === 'unameNew' ? 'unameMsg' : 'unameMsg2') }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !currentUid || !$('#sheet').hidden) return;
  const now = Date.now();
  if (viewing) { if (now - viewing.lastLoad > 60000) loadFriend() } else if (now - lastLoad > 60000) loadData();
  if (now - fr.lastLoad > 60000) loadSocial();
  if (feed.state !== 'idle' && now - feed.lastLoad > 60000) loadFeed(); // catch anything missed while the phone slept
  else if (tab === 'feed') render(); // refresh the "5m ago" times
});

/* ---------- boot ---------- */
(function boot() {
  $('#sky0').innerHTML = skyInner();
  $('#clouds0').innerHTML = CLOUDS;
  document.querySelectorAll('[data-px]').forEach(el => el.innerHTML = pixel(el.dataset.px === 'spark' ? SPARK : STAR));
  document.querySelectorAll('[data-ic]').forEach(el => el.innerHTML = ic(el.dataset.ic));
  try { sort = localStorage.getItem('ra-sort') || 'new'; $('#sort').value = sort } catch (_) { }
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  if (!sb) { showAuth('in'); authMsg('The app is missing its connection settings (config.js).'); return }
  sb.auth.onAuthStateChange((event, session) => {
    setTimeout(() => { // never await Supabase calls inside this callback
      if (event === 'PASSWORD_RECOVERY') { showAuth('reset'); return }
      if (event === 'SIGNED_OUT') { if (currentUid) { leaveApp() } showAuth('in'); return }
      if (session?.user) { if (authMode === 'reset' && !$('#auth').hidden) return; if (session.user.id !== currentUid) enterApp(session.user); else user = session.user }
      else if (event === 'INITIAL_SESSION') showAuth('in');
    }, 0);
  });
})();
})();
