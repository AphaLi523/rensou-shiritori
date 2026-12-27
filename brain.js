/* ミニくーちゃん：連想度を自分で計算する小さな審判。外部のAIは使わない。
   1. 言葉の意味を128個の数で表したデータ（data/）で、意味の近さと思いつきやすさを出す
   2. Wikipediaを検索して、2つの言葉が一緒に出てくる度合いを出す
   それぞれ25点、合計100点。同じ言葉の組なら、Wikipediaの件数が変わらない限り同じ点になる。 */
const Brain = (() => {
  const DIM = 128, WIKI = 'https://ja.wikipedia.org/w/api.php', PAGES = 1.45e6;
  let W = [], V = null, norm = null; const byRead = new Map(), bySurf = new Map(), cache = new Map();
  const hira = s => String(s ?? '').normalize('NFKC').replace(/[\s・、。!?「」]/g, '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const isKana = s => /^[ぁ-ゖ][ぁ-ゖー]*$/.test(s);
  const push = (m, k, v) => m.has(k) ? m.get(k).includes(v) || m.get(k).push(v) : m.set(k, [v]);
  const clamp = (x, a = 0, b = 25) => Math.round(Math.min(b, Math.max(a, x)));

  function init(text, buf) {
    V = new Int8Array(buf);
    W = text.trimEnd().split('\n').map((l, i) => {
      const [s, r, show, al] = l.split('\t');
      const w = { s, r: r.split('/'), show: show || s };
      push(bySurf, s, i); w.r.forEach(y => push(byRead, y, i));
      if (al) al.split('/').forEach(a => { push(bySurf, a, i); const k = hira(a); if (isKana(k)) push(byRead, k, i); });
      return w;
    });
    norm = new Float32Array(W.length);
    for (let i = 0; i < W.length; i++) { let n = 0; for (let j = i * DIM, e = j + DIM; j < e; j++) n += V[j] * V[j]; norm[i] = Math.sqrt(n) || 1; }
  }
  const vec = i => { const o = new Float32Array(DIM); for (let j = 0; j < DIM; j++) o[j] = V[i * DIM + j] / norm[i]; return o; };
  const dot = (a, b) => { let s = 0; for (let j = 0; j < DIM; j++) s += a[j] * b[j]; return s; };
  const simAll = v => { const o = new Float32Array(W.length); for (let i = 0, k = 0; i < o.length; i++) { let s = 0; for (let j = 0; j < DIM; j++) s += v[j] * V[k++]; o[i] = s / norm[i]; } return o; };

  /* 入力した言葉を辞書から探す。かなの時は同じ読みの言葉をすべて候補にする */
  function find(word) {
    const w = String(word).normalize('NFKC').replace(/\s/g, ''), k = hira(w), kanaOnly = isKana(k);
    const look = x => kanaOnly && !(/[ァ-ヶ]/.test(x) && bySurf.has(x)) ? byRead.get(hira(x)) : bySurf.get(x);
    let ids = look(w), pre = '';
    if (!ids && /^[おご御]./.test(w)) { ids = look(w.slice(1)); pre = hira(w[0] === '御' ? 'お' : w[0]); }
    const reads = kanaOnly ? [k] : ids ? [...new Set(ids.flatMap(i => W[i].r))].map(r => pre + r) : [];
    return { word: w, ids: ids || [], reads, known: !!ids };
  }
  /* 辞書にない長い言葉は、知っている部分に分けて意味を足し合わせる */
  function pieces(word) {
    const w = String(word).normalize('NFKC'), m = isKana(hira(w)) ? byRead : bySurf, s = m === byRead ? hira(w) : w, out = [];
    for (let i = 0; i < s.length;) {
      let n = Math.min(10, s.length - i);
      for (; n > 0; n--) { const h = m.get(s.slice(i, i + n)); if (h && (n > 1 || /[一-龥]/.test(s[i]))) { out.push(Math.min(...h)); break; } }
      i += Math.max(1, n);
    }
    return out;
  }
  function meanings(word) {
    const f = find(word);
    if (f.known) {
      /* 同じ読みの言葉は、珍しいものほど選ばれにくくする */
      const ids = f.ids.slice().sort((x, y) => x - y).slice(0, 6), base = Math.max(ids[0], 300);
      return ids.map(i => ({ id: i, v: vec(i), term: W[i].show, rare: Math.max(0, Math.log10(i / base)) * .12 }));
    }
    const p = pieces(word); if (!p.length) return [{ id: -1, v: null, term: f.word }];
    const v = new Float32Array(DIM); for (const i of p) { const x = vec(i); for (let j = 0; j < DIM; j++) v[j] += x[j]; }
    const n = Math.sqrt(dot(v, v)) || 1; return [{ id: -1, v: v.map(x => x / n), term: f.word }];
  }

  async function wiki(params, signal) {
    const url = WIKI + '?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...params });
    if (cache.has(url)) return cache.get(url);
    const c = new AbortController(), t = setTimeout(() => c.abort(), 6000), stop = () => c.abort();
    signal?.addEventListener('abort', stop);
    try {
      const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw Error('wiki ' + r.status);
      const j = await r.json(); if (j.error) throw Error(j.error.code);
      cache.set(url, j.query); return j.query;
    } finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
  }
  const hits = async (terms, signal) => (await wiki({ list: 'search', srlimit: '1', srprop: '', srinfo: 'totalhits', srsearch: terms.map(t => '"' + t.replace(/"/g, '') + '"').join(' ') }, signal)).searchinfo.totalhits;
  /* 辞書にない言葉がWikipediaの見出しにあるか */
  async function exists(word, signal) {
    const k = hira(word), kata = k.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));
    const q = await wiki({ titles: [...new Set([word, k, kata])].join('|').replace(/[#<>[\]{}]/g, ''), redirects: '1' }, signal);
    return (q.pages || []).some(p => !p.missing && !p.invalid);
  }

  const nearPt = c => clamp((c - .05) / .55 * 25), quickPt = r => clamp(25 * (1 - Math.log10(r + 1) / Math.log10(50000)));
  const LINE = { soft: 16, mid: 22, hard: 40 };

  /* 2語の両方に近い、よく使う言葉を1つ探す（コメント用） */
  const NGWORD = /[性死殺姦淫裸]|エロ|セックス|アダルト/;
  function bridge(A, B, a, b, words) {
    let best = -1, bs = .38;
    for (let i = 300; i < 9000; i++) {
      const m = Math.min(A[i], B[i]); if (m <= bs) continue;
      const s = W[i].show; if (!/^[一-龥々][一-龥々ぁ-ん]+$|^[ァ-ヶー]{3,}$/.test(s) || NGWORD.test(s) || i === a.id || i === b.id || words.some(w => w.includes(s) || s.includes(w) || W[i].r.includes(hira(w)))) continue;
      best = i; bs = m;
    }
    return best < 0 ? '' : W[best].show;
  }

  async function judge(prev, word, level, signal) {
    let top = null;
    for (const a of meanings(prev)) {
      if (!a.v) continue; const A = simAll(a.v);
      for (const b of meanings(word)) {
        if (!b.v || a.id >= 0 && a.id === b.id) continue;
        const c = dot(a.v, b.v), e = c - (a.rare || 0) - (b.rare || 0); if (top && e <= top.e) continue;
        top = { a, b, c, e, A };
      }
    }
    let near = 0, quick = 0, br = '';
    if (top) {
      const B = simAll(top.b.v); let ra = 0, rb = 0;
      for (let i = 0; i < W.length; i++) { if (top.A[i] > top.c + 1e-6 && i !== top.a.id) ra++; if (B[i] > top.c + 1e-6 && i !== top.b.id) rb++; }
      near = nearPt(top.e); quick = quickPt(Math.min(ra, rb));
      br = bridge(top.A, B, top.a, top.b, [prev, word, top.a.term, top.b.term]);
    }
    const ta = top ? top.a.term : prev, tb = top ? top.b.term : word;
    let parts, looked = true;
    try {
      const [na, nb, ab] = await Promise.all([hits([ta], signal), hits([tb], signal), hits([ta, tb], signal)]);
      let to = 0, dep = 0;
      if (ab > 0 && na > 0 && nb > 0) {
        const pmi = Math.log(ab * PAGES / (na * nb)), npmi = pmi / Math.max(.1, -Math.log(ab / PAGES));
        to = clamp((npmi - .1) / .4 * 25) * Math.min(1, ab / 5);
        dep = pmi > 0 ? clamp((Math.log10(ab / Math.min(na, nb)) + 2.3) / 1.8 * 25) * Math.min(1, ab / 5) : 0;
      }
      parts = [near, quick, Math.round(to), Math.round(dep)];
    } catch (e) { if (signal?.aborted) throw e; looked = false; parts = [near * 2, quick * 2]; }
    const score = parts.reduce((x, y) => x + y, 0), link = score >= LINE[level];
    const pair = `「${ta}」と「${tb}」`;
    const note = !link ? `${pair}は、調べてもあまり結びつきが見つからなかったよ。`
      : score >= 75 ? `${pair}はばっちりの連想！` + (br ? `「${br}」つながりだね。` : '')
      : br ? `どちらも「${br}」に近い言葉だね。`
      : looked && parts[2] + parts[3] > near + quick ? 'Wikipediaで一緒によく出てくるよ。' : '意味が少し近いね。';
    return { link, score, parts, note, looked, cos: top?.c ?? 0 };
  }

  /* NGのあとの説明。説明に出てくる言葉が、前後の言葉の橋渡しになっていればOKにする */
  function appeal(prev, word, why, level) {
    const pa = meanings(prev).filter(x => x.v), pb = meanings(word).filter(x => x.v), skip = new Set([...find(prev).ids, ...find(word).ids]);
    const ids = new Set(), s = String(why).normalize('NFKC');
    for (let i = 0; i < s.length; i++) for (let n = Math.min(8, s.length - i); n > 0; n--) {
      const t = s.slice(i, i + n), h = bySurf.get(t) || (n > 1 && isKana(hira(t)) ? byRead.get(hira(t)) : null);
      if (h && (n > 1 || /[一-龥]/.test(t))) { h.forEach(x => x > 200 && !skip.has(x) && ids.add(x)); i += n - 1; break; }
    }
    let best = 0, via = '';
    for (const i of ids) { const v = vec(i), m = Math.min(Math.max(...pa.map(a => dot(a.v, v)), 0), Math.max(...pb.map(b => dot(b.v, v)), 0)); if (m > best) { best = m; via = W[i].show; } }
    const line = { soft: .11, mid: .14, hard: .22 }[level], link = best >= line;
    const each = Math.min(10, Math.round(best * 20));
    return { link, score: each * 4, parts: [each * 4], note: link ? `「${via}」でつながるんだね、納得！` : 'その説明だと、まだつながりが見えなかったよ。' };
  }

  /* ヒント：次の音で始まる、近い意味のよく使う言葉 */
  function hint(prev, starts, used) {
    let best = null;
    for (const a of meanings(prev)) {
      if (!a.v) continue; const A = simAll(a.v);
      for (let i = 100; i < 20000; i++) {
        if (A[i] < .15 || best && A[i] <= best.s || i === a.id || NGWORD.test(W[i].s)) continue;
        const r = W[i].r.find(y => y.length > 1 && starts(y) && !/[んー]$/.test(y) && !used.includes(y)); if (!r) continue;
        best = { s: A[i], r };
      }
    }
    if (!best) return null;
    const r = best.r; return r.length + '文字で「' + r[0] + (r.length > 3 ? r[1] : '') + '○'.repeat(r.length - (r.length > 3 ? 2 : 1)) + '」';
  }
  return { init, find, exists, judge, appeal, hint, hira, isKana, ready: () => !!V };
})();
if (typeof module !== 'undefined') module.exports = Brain;
