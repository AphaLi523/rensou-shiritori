{
const $ = id => document.getElementById(id);
const { hira: kana, isKana } = Brain;

/* ---- くーちゃんの絵 ---- */
const KU = `<svg class="ku" viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="60" cy="112" rx="38" ry="5" fill="#241a35" opacity=".18"/><g class="bod">
<path d="M66 24 52 12 66 3" fill="none" stroke="#b9502f" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M60 22c30 0 46 20 46 48 0 27-16 41-46 41S14 97 14 70c0-28 16-48 46-48z" fill="#ee7f57"/>
<path d="M106 70c0 27-16 41-46 41-22 0-37-8-43-23 12 9 27 12 43 10 24-3 36-19 38-46 5 5 8 11 8 18z" fill="#d9643c"/>
<ellipse cx="38" cy="40" rx="10" ry="6" fill="#ffb08f" transform="rotate(-35 38 40)"/>
<g fill="#ffb3a0"><ellipse cx="32" cy="77" rx="7" ry="4.5"/><ellipse cx="88" cy="77" rx="7" ry="4.5"/></g>
<g fill="none" stroke="#241a35" stroke-width="4" stroke-linecap="round">
<g class="f idle"><path d="M44 62v7M76 62v7M54 77q6 6 12 0"/></g>
<g class="f think"><path d="M44 58v6M76 58v6M55 79h9"/></g>
<g class="f ok"><path d="M38 67q6-8 12 0M70 67q6-8 12 0"/><path d="M51 76h18q-2 12-9 12t-9-12z" fill="#241a35"/></g>
<g class="f ng"><path d="M39 62l10 5M81 62l-10 5M53 83q7-7 14 0"/></g></g>
<g class="f think"><circle cx="94" cy="86" r="13" fill="#d8f3ff" stroke="#241a35" stroke-width="4"/><path d="M103 96l10 11" stroke="#241a35" stroke-width="6" stroke-linecap="round"/></g>
</g></svg>`;
for (const [id, face] of [['kuTop', 'idle'], ['kuGame', 'idle'], ['kuEnd', 'ok'], ['kuJoin', 'think']]) { $(id).innerHTML = KU; $(id).dataset.face = face; }

/* ---- しりとりのつなぎ ---- */
const SMALL = { 'ぁ': 'あ', 'ぃ': 'い', 'ぅ': 'う', 'ぇ': 'え', 'ぉ': 'お', 'っ': 'つ', 'ゃ': 'や', 'ゅ': 'ゆ', 'ょ': 'よ', 'ゎ': 'わ', 'を': 'お', 'ぢ': 'じ', 'づ': 'ず' };
const big = c => SMALL[c] || c;
const first = r => big(r[0]);
const last = r => big(r.replace(/ー+$/, '').slice(-1));
const plain = c => c.normalize('NFD')[0];
const joins = (need, r) => first(r) === need || (S.loose && plain(first(r)) === plain(need));

const STARTERS = ['うみ', 'さくら', 'おまつり', 'ゆき', 'なつやすみ', 'ねこ', 'はなび', 'たいよう', 'ひこうき', 'おにぎり', 'まくら', 'あめ', 'ピアノ', 'すいか', 'えいが', 'つき', 'もり', 'カレー', 'でんしゃ', 'こおり', 'クリスマス', 'ともだち', 'ゆうえんち'];
const pick = not => { const a = STARTERS.filter(w => !not.includes(kana(w))), b = a.length ? a : STARTERS; return b[Math.floor(Math.random() * b.length)]; };

/* ---- 保存（この端末のブラウザだけ） ---- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('rensou.' + k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem('rensou.' + k, JSON.stringify(v)); } catch {} };

/* ---- 言葉データの読み込み ---- */
let brainP = null;
function loadBrain(on = () => {}) {
  return brainP ||= (async () => {
    const [t, v] = await Promise.all([fetch('data/words.txt'), fetch('data/vectors.bin')]);
    if (!t.ok || !v.ok) throw Error('data');
    const text = await t.text(), rd = v.body.getReader(), buf = new Uint8Array(6400000); let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; buf.set(value, n); n += value.length; on(Math.round(n / buf.length * 100)); }
    if (n !== buf.length) throw Error('data');
    Brain.init(text, buf.buffer);
  })().catch(e => { brainP = null; throw e; });
}

/* ---- ゲームの状態 ----
   オンラインでは部屋を作った人（ホスト）の端末が進行と判定をすべて行い、状態Sを相手に送る。
   role: local=1台で交代、host=部屋主（先攻）、guest=招待された人（後攻） */
let S = null, past = [], ctl = null, left = 0, saved = load('game', null), role = 'local', inKey = '';
const me = () => role === 'host' ? 0 : role === 'guest' ? 1 : null;
const save = () => { if (role !== 'guest') store('game', S && !S.over ? S : null); };
const cur = () => S.chain[S.chain.length - 1];
const other = () => 1 - S.turn;
const isPts = () => S.mode === 'pts';
const say = (t, face = 'idle') => { S.msg = t; S.face = face; };
const remember = () => { past.push(JSON.stringify(S)); if (past.length > 20) past.shift(); };
const PARTS = ['意味', '思いつき', 'Wiki', '濃さ'];

function show(id) { let ch = false; for (const s of ['setup', 'join', 'game', 'end']) { if ($(s).hidden === (s === id)) ch = true; $(s).hidden = s !== id; } if (ch) scrollTo(0, 0); }

/* 状態が変わるたびに呼ぶ。ホストなら相手にも送る */
function draw() { if (role !== 'guest') { S.left = left; save(); if (role === 'host') net.send({ t: 'state', S }); } paint(); }

function paint() {
  if (S.over) return paintEnd();
  show('game');
  document.body.className = 't' + S.turn;
  const mine = me() === null || me() === S.turn, judge = me() === null || me() === other();
  for (const i of [0, 1]) {
    $('pl' + i).className = 'pl' + (i === S.turn ? ' on' : '');
    $('pl' + i).firstChild.textContent = S.names[i] + (me() === i ? '（自分）' : '');
    const h = $('pl' + i).lastChild;
    h.textContent = isPts() ? S.pts[i] + '点 ' + Math.min(S.rounds, S.turns[i] + (i === S.turn ? 1 : 0)) + '/' + S.rounds : '♥'.repeat(S.lives[i]) + '♡'.repeat(S.max - S.lives[i]);
    h.setAttribute('aria-label', isPts() ? S.pts[i] + '点、' + S.rounds + '回中' + S.turns[i] + '回終了' : 'ハート' + S.lives[i]);
  }
  $('kuGame').dataset.face = S.face; $('bub').textContent = S.msg;
  $('word').textContent = cur().word; $('who').textContent = S.names[S.turn];
  const n = last(cur().reading), p = plain(n);
  $('need').textContent = S.loose && p !== n ? n + '・' + p : n;
  $('play').hidden = !mine || S.step !== 'play'; $('appeal').hidden = !mine || S.step !== 'appeal'; $('vote').hidden = !judge || S.step !== 'vote';
  for (const b of document.querySelectorAll('#play button,#appeal button')) b.disabled = S.busy;
  $('ans').readOnly = S.busy;
  $('hint').hidden = S.judge === 'us'; $('hint').textContent = 'ヒント あと' + S.hints[S.turn]; $('hint').disabled = S.busy || !S.hints[S.turn];
  $('pass').textContent = isPts() ? 'パス 0点' : 'パス ♥−1'; $('giveup').textContent = isPts() ? 'あきらめる 0点' : 'あきらめる ♥−1';
  $('undo').hidden = role !== 'local'; $('undo').disabled = S.busy || !past.length;
  $('clock').hidden = !S.limit;
  const key = S.chain.length + '/' + S.turn + '/' + S.miss;
  if (key !== inKey) { if (inKey) $('ans').value = $('why').value = ''; inKey = key; }
  if (S.shake && S.shake !== paint.shook && mine) { const f = $('play'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); $('ans').focus(); }
  paint.shook = S.shake;
  const log = $('log'); log.textContent = '';
  [...S.chain].reverse().forEach(c => {
    const li = document.createElement('li'), add = (t, s, k) => { const e = document.createElement(t); e.textContent = s; if (k) e.className = k; li.append(e); return e; };
    const b = add('b', c.word);
    if (kana(c.word) !== c.reading) { const r = document.createElement('span'); r.textContent = '（' + c.reading + '）'; b.append(r); }
    add('span', c.score ? c.score + '点' : '', 'dots');
    add('em', (c.by < 0 ? 'スタート' : S.names[c.by]) + (c.note ? '：' + c.note : ''));
    if (c.parts) add('em', c.parts.length === 1 ? '説明で納得 ' + c.parts[0] : c.parts.map((x, i) => PARTS[i] + ' ' + x).join('　') + (c.parts.length === 2 ? '（Wikiなし）' : ''), 'parts');
    log.append(li);
  });
}
function paintEnd() {
  const { loser, why } = S.end, linked = S.chain.filter(c => c.by >= 0), best = linked.filter(c => c.score).sort((a, b) => b.score - a.score)[0];
  document.body.className = 't' + (loser === 1 ? 0 : 1);
  $('winner').textContent = loser < 0 ? '引き分け！' : S.names[1 - loser] + 'の勝ち！'; $('reason').textContent = why;
  $('count').textContent = linked.length + '語'; $('best').hidden = !best;
  if (best) { const p = S.chain[S.chain.indexOf(best) - 1]; $('best').textContent = `くーちゃんのお気に入り：${p.word} → ${best.word}（${S.names[best.by]}、${best.score}点）`; }
  $('again').disabled = role === 'guest'; $('again').textContent = role === 'guest' ? '相手の「もう一回」を待ってるよ' : 'もう一回';
  show('end');
}

const resetClock = () => { left = S.limit; };
const nudge = t => { S.busy = false; S.step = 'play'; S.try = null; S.shake = (S.shake || 0) + 1; say(t, 'ng'); draw(); };
function finish(loser, why) { S.over = true; S.busy = false; S.end = { loser, why }; saved = null; past = []; draw(); }
function doneAll() {
  if (!isPts() || S.turns.some(t => t < S.rounds)) return false;
  const [a, b] = S.pts;
  finish(a === b ? -1 : a > b ? 1 : 0, `${S.names[0]} ${a}点 対 ${S.names[1]} ${b}点`); return true;
}
function hurt() {
  S.lives[S.turn]--; if (S.lives[S.turn] > 0) return true;
  finish(S.turn, S.names[S.turn] + 'のハートがなくなったよ'); return false;
}
/* 番を相手にわたす（パス、時間切れ、点数勝負のNG） */
function skip(label) {
  remember(); const who = S.names[S.turn];
  S.step = 'play'; S.try = null; S.busy = false; S.miss++;
  if (isPts()) { S.turns[S.turn]++; if (doneAll()) return; } else if (!hurt()) return;
  S.turn = other(); S.skips++;
  if (S.skips >= 2) {
    const w = pick(S.chain.map(c => c.reading));
    S.chain.push({ word: w, reading: kana(w), by: -1, note: '2人ともつながらず変更' }); S.skips = 0;
    say(`${who}は${label}。2人ともむずかしかったね。新しい言葉「${w}」からいくよ！`);
  } else say(`${who}は${label}。同じ言葉から${S.names[S.turn]}がつないでね。`);
  resetClock(); draw();
}
function accept(t, note, score, parts) {
  remember();
  S.chain.push({ word: t.word, reading: t.reading, by: S.turn, note, score, parts });
  if (isPts()) { S.pts[S.turn] += score; S.turns[S.turn]++; if (doneAll()) return; }
  S.step = 'play'; S.try = null; S.skips = 0; S.turn = other();
  say((parts ? score + '点！ ' : 'OK！ ') + (note || `「${t.word}」でつながったよ`), 'ok'); resetClock(); draw();
}
function reject(note, canAppeal) {
  if (canAppeal) { S.step = 'appeal'; say('NG！ ' + note + ' どうつながるか、1回だけ説明できるよ。', 'ng'); return draw(); }
  if (isPts()) return skip('NGで0点');
  remember(); S.step = 'play'; S.try = null; S.miss++;
  if (!hurt()) return;
  say(`NG、ハート−1。${note} 別の言葉でもう一回！`, 'ng'); resetClock(); draw();
}
function chainCheck(word, r) {
  const need = last(cur().reading);
  if (!joins(need, r)) { nudge(`「${need}」から始まる言葉にしてね。「${word}」は「${first(r)}」からだよ。`); return false; }
  if (S.chain.some(c => c.reading === r)) { nudge(`「${word}」はもう出たよ。別の言葉にしてね。`); return false; }
  if (last(r) === 'ん') { if (isPts()) skip(`「${word}」が「ん」で終わって0点`); else finish(S.turn, `「${word}」は「ん」で終わっちゃった`); return false; }
  return true;
}

/* ---- プレイヤーの操作（ホスト側で実行） ---- */
async function submit(raw) {
  const word = String(raw).trim().slice(0, 20); if (!word) return;
  const k = kana(word);
  if (S.judge === 'us') {
    if (!isKana(k)) return nudge('ひらがなかカタカナで入れてね。');
    if (!chainCheck(word, k)) return;
    S.try = { word, reading: k }; S.step = 'vote';
    say(`「${cur().word}」から「${word}」は連想できる？ ${S.names[other()]}が決めてね。`); return draw();
  }
  const my = ctl = new AbortController(), prev = cur(), need = last(prev.reading);
  S.busy = true; say(`「${prev.word}」と「${word}」…調べてるよ`, 'think'); draw();
  const gone = () => ctl !== my;
  try {
    await loadBrain(); if (gone()) return;
    const f = Brain.find(word), reading = isKana(k) ? k : f.reads.find(r => joins(need, r)) || f.reads[0];
    if (!reading) return nudge(`「${word}」の読みが分からないよ。ひらがなで入れてみてね。`);
    if (!chainCheck(word, reading)) return;
    if (!f.known) {
      let ok; try { ok = await Brain.exists(word, my.signal); } catch { ok = null; }
      if (gone()) return;
      if (!ok) return nudge(ok === null ? `「${word}」は辞書になくて、Wikipediaにもつながらなかったよ。別の言葉にしてみてね。` : `「${word}」は見つからなかったよ。書き方を変えるか、別の言葉にしてね。`);
    }
    const res = await Brain.judge(prev.word, word, S.level, my.signal); if (gone()) return;
    S.busy = false; S.try = { word, reading };
    if (res.link) accept(S.try, res.note, res.score, res.parts); else reject(res.note, true);
  } catch { if (!gone()) nudge('言葉のデータを読み込めなかったよ。電波のいい所でもう一回ためしてね。'); }
}
const ACT = {
  word: v => S.step === 'play' && submit(v),
  pass: () => S.step === 'play' && skip('パス'),
  why: v => {
    if (S.step !== 'appeal' || !String(v).trim()) return;
    const r = Brain.appeal(cur().word, S.try.word, String(v).slice(0, 80), S.level);
    if (r.link) accept(S.try, r.note, r.score, r.parts); else reject(r.note, false);
  },
  giveup: () => S.step === 'appeal' && reject('', false),
  hint: async () => {
    if (S.step !== 'play' || !S.hints[S.turn] || S.judge === 'us') return;
    const g = S; try { await loadBrain(); } catch { return nudge('言葉のデータを読み込めなかったよ。'); }
    if (S !== g || S.busy || S.over) return;
    const need = last(cur().reading), h = Brain.hint(cur().word, r => joins(need, r), S.chain.map(c => c.reading));
    if (h) { S.hints[S.turn]--; say('ヒント：' + h); } else say('この言葉はヒントが見つからなかった、ごめんね。', 'ng');
    draw();
  },
  vote: v => { if (S.step !== 'vote') return; if (v) accept(S.try, '', 0); else reject('', false); }
};
/* 相手の番の操作は受け付けない */
function act(who, type, v) {
  if (!S || S.over || S.busy || !Object.hasOwn(ACT, type)) return;
  if (who !== null && who !== (type === 'vote' ? other() : S.turn)) return;
  ACT[type](v);
}
const send = (type, v) => role === 'guest' ? net.send({ t: 'act', type, v }) : act(me(), type, v);

setInterval(() => {
  if (!S || S.over || !S.limit || $('game').hidden || S.busy || S.step !== 'play' || document.hidden && role === 'local') return;
  if (role === 'host' && !net.open()) return;
  left = Math.max(0, left - .25); $('clock').firstChild.style.width = left / S.limit * 100 + '%';
  if (left <= 0 && role !== 'guest') skip('時間切れ');
}, 250);

/* ---- オンライン（PeerJSで端末同士を直接つなぐ） ---- */
const net = (() => {
  let peer = null, conn = null, code = '', alive = 0, timer = null, gname = '';
  const OPT = window.PEER_OPTIONS || {}, PRE = 'rensou-shiritori-';
  const status = t => { $('net').textContent = t; $('netGame').textContent = t; $('netGame').hidden = !t; };
  const lib = () => window.Peer ? Promise.resolve() : new Promise((ok, ng) => { const s = document.createElement('script'); s.src = 'lib/peerjs.min.js'; s.onload = ok; s.onerror = ng; document.head.append(s); });
  const open = () => !!conn?.open;
  const sendMsg = m => { if (open()) conn.send(m); };
  function close() { clearInterval(timer); timer = null; const p = peer; peer = conn = null; p?.destroy(); status(''); }
  /* つながっているか3秒ごとに確かめ、切れていたらつなぎ直す */
  function watch(again) {
    clearInterval(timer); alive = Date.now();
    timer = setInterval(() => {
      sendMsg({ t: 'ping' });
      if (Date.now() - alive > 12000) { alive = Date.now(); again(); }
    }, 3000);
  }
  const dead = () => { try { conn?.close(); } catch {} conn = null; };

  async function host(c) {
    close(); role = 'host'; code = c; status('部屋を準備してるよ…'); await lib();
    const make = () => {
      peer?.destroy(); const p = peer = new Peer(PRE + code, OPT);
      p.on('open', () => { if (p === peer && !open()) status('友達を待ってるよ…'); });
      p.on('disconnected', () => p === peer && !p.destroyed && setTimeout(() => p === peer && p.reconnect(), 1500));
      p.on('error', e => { if (p === peer && e.type !== 'peer-unavailable') { status('通信の準備をやり直してるよ…'); setTimeout(() => p === peer && make(), 4000); } });
      p.on('connection', k => {
        if (open() && Date.now() - alive < 8000) { k.on('open', () => { k.send({ t: 'full' }); setTimeout(() => k.close(), 500); }); return; }
        dead(); conn = k; alive = Date.now();
        k.on('data', m => {
          if (k !== conn || !m || typeof m !== 'object') return; alive = Date.now();
          if (m.t === 'hello') { status(''); const n = String(m.name || '').trim().slice(0, 8) || 'プレイヤー2'; if (S && !S.over) { S.names[1] = n; draw(); } else begin(n); }
          else if (m.t === 'act') act(1, String(m.type), m.v);
        });
        k.on('close', () => { if (k === conn) { conn = null; status('相手との通信が切れたよ。戻ってくるのを待ってるね…'); } });
      });
    };
    make();
    watch(() => { if (conn) { dead(); status('相手との通信が切れたよ。戻ってくるのを待ってるね…'); } });
  }
  async function join(c, name) {
    close(); role = 'guest'; code = c; gname = name; status('部屋につないでるよ…'); await lib();
    const make = () => {
      dead(); peer?.destroy(); const p = peer = new Peer(OPT);
      p.on('open', () => {
        if (p !== peer) return; const k = conn = p.connect(PRE + code, { reliable: true });
        k.on('open', () => { alive = Date.now(); k.send({ t: 'hello', name: gname }); });
        k.on('data', m => {
          if (k !== conn || !m || typeof m !== 'object') return; alive = Date.now();
          if (m.t === 'full') { close(); return status('この部屋はもう2人いるよ。'); }
          if (m.t === 'state' && m.S) { status(''); S = m.S; left = S.left; paint(); }
        });
        k.on('close', () => { if (k === conn) { conn = null; status('通信が切れたよ。つなぎ直してるね…'); alive = Math.min(alive, Date.now() - 9000); } });
      });
      p.on('error', e => { if (p === peer) status(e.type === 'peer-unavailable' ? '部屋が見つからないよ。相手が画面を開いているか確かめてね。つなぎ直してるよ…' : 'うまくつながらないよ。つなぎ直してるね…'); });
    };
    make(); watch(() => { status('つなぎ直してるよ…'); make(); });
  }
  return { host, join, close, open, send: sendMsg, status, code: () => code };
})();

/* ---- 設定画面 ---- */
const FIELDS = ['n1', 'n2', 'mode', 'rounds', 'judge', 'level', 'hearts', 'limit', 'loose'];
const conf = load('conf', {});
for (const f of FIELDS) { if (conf[f] != null) $(f).value = conf[f]; $(f).addEventListener('change', keep); }
function keep() { store('conf', Object.fromEntries(FIELDS.map(f => [f, $(f).value]))); view(); }
function view() {
  const us = $('judge').value === 'us'; if (us) $('mode').value = 'life'; $('mode').disabled = us;
  const p = $('mode').value === 'pts'; $('rounds').disabled = !p; $('hearts').disabled = p;
}
$('first').value = pick([]);
$('shuffle').onclick = () => { $('first').value = pick([kana($('first').value)]); };
const setupErr = t => { $('setupErr').textContent = t; $('setupErr').hidden = !t; };
function valid() {
  const r = kana($('first').value), ok = isKana(r) && last(r) !== 'ん';
  setupErr(ok ? '' : 'さいしょの言葉は、「ん」で終わらないひらがなかカタカナにしてね。'); if (ok) keep(); return ok;
}
function begin(n2) {
  const word = $('first').value.trim(), r = kana(word), max = +$('hearts').value;
  ctl = null; past = []; inKey = ''; $('ans').value = $('why').value = '';
  S = { names: [$('n1').value.trim() || 'プレイヤー1', n2 || $('n2').value.trim() || 'プレイヤー2'], lives: [max, max], hints: [2, 2], max, turn: 0,
    mode: $('mode').value, rounds: +$('rounds').value, pts: [0, 0], turns: [0, 0], judge: $('judge').value, level: $('level').value, limit: +$('limit').value, loose: $('loose').value === '1',
    chain: [{ word, reading: r, by: -1 }], step: 'play', skips: 0, miss: 0, shake: 0, busy: false, try: null, over: false, room: role === 'host' ? net.code() : '' };
  say(`「${word}」から連想できて、「${last(r)}」で始まる言葉は？`); resetClock(); draw();
}
function setup() {
  ctl?.abort(); ctl = null;
  if (role !== 'guest' && S && !S.over) { S.busy = false; saved = S; save(); }
  net.close(); role = 'local'; S = null;
  if (location.search) history.replaceState(null, '', location.pathname);
  $('resume').hidden = !saved; document.body.className = ''; $('first').value = pick([kana($('first').value)]); view(); show('setup');
  if ($('judge').value === 'ku') loadBrain().catch(() => {});
}
const invite = () => location.origin + location.pathname + '?room=' + net.code();
function lobby(title, isHost) { $('joinTitle').textContent = title; $('hostBox').hidden = !isHost; $('guestBox').hidden = isHost; show('join'); }
async function openRoom(code) {
  try { await net.host(code); } catch { return net.status('通信の部品を読み込めなかったよ。ページを開き直してね。'); }
  $('code').textContent = code; $('link').value = invite();
}

$('start').onclick = () => { if (valid()) { role = 'local'; begin(); } };
$('host').onclick = () => {
  if (!valid()) return; S = null; saved = null;
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = [...crypto.getRandomValues(new Uint8Array(6))].map(n => A[n % A.length]).join('');
  $('code').textContent = code; lobby('友達を待ってるよ', true); openRoom(code);
};
$('share').onclick = async () => {
  if (navigator.share) { try { await navigator.share({ title: '連想しりとり', text: '連想しりとりで対戦しよう！', url: invite() }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(invite()); $('share').textContent = 'コピーしたよ'; } catch { $('link').select(); }
};
if (navigator.share) $('share').textContent = '招待リンクを送る';
$('enter').onclick = () => { const n = $('gname').value.trim(); store('gname', n); $('enter').disabled = true; net.join(roomCode, n).catch(() => { $('enter').disabled = false; net.status('通信の部品を読み込めなかったよ。ページを開き直してね。'); }); };
$('again').onclick = () => { if (role === 'guest') return; $('first').value = pick([S.chain[0].reading]); begin(S.names[1]); };
$('home').onclick = $('quit').onclick = $('leave').onclick = setup;
$('resume').onclick = () => {
  if (!saved) return; const g = saved; past = []; inKey = '';
  g.busy = false; if (g.face === 'think') { g.step = 'play'; g.face = 'idle'; g.msg = 'つづきからいくよ！'; }
  role = g.room ? 'host' : 'local'; S = g; resetClock(); draw();
  if (g.room) openRoom(g.room);
};
$('play').onsubmit = e => { e.preventDefault(); const v = $('ans').value.trim(); if (v && !S.busy) { $('ans').blur(); send('word', v); } };
$('ans').onkeydown = e => { if (e.key === 'Enter' && e.isComposing) e.preventDefault(); };
$('appeal').onsubmit = e => { e.preventDefault(); const v = $('why').value.trim(); if (v) { $('why').blur(); send('why', v); } else $('why').focus(); };
$('hint').onclick = () => send('hint'); $('pass').onclick = () => send('pass'); $('giveup').onclick = () => send('giveup');
$('voteOk').onclick = () => send('vote', true); $('voteNg').onclick = () => send('vote', false);
$('undo').onclick = () => { if (S.busy || !past.length) return; S = JSON.parse(past.pop()); S.step = 'play'; S.try = null; S.busy = false; say('1手もどしたよ。'); resetClock(); draw(); };

const roomCode = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
if (roomCode) { $('gname').value = load('gname', ''); lobby('対戦に招待されたよ！', false); } else setup();
}
