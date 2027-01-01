/* 一級建築士 学科 問題アプリ（データは data.js の window.QDATA） */
(() => {
  'use strict';
  const D = window.QDATA || { subjects: {}, questions: [], cards: [] };
  const SUBJ = D.subjects;                       // { keikaku: '計画', ... }
  // 科目の問題（data_<科目>.js）は起動後に並行して読む。そろうまではホームを data.js の数（stats）で出す
  const QS = D.questions;
  let QMAP = {}, OQ = [], OQMAP = {}, isReady = false, loadErr = [];
  let JR = [], JRMAP = {};                 // 実例集（data_jr.js、起動後に読む）
  const isMain = q => !q.auto && !q.jr;   // 科目別・模試に使う問題
  // 一問一答：4択の肢（build.py が ○× を二重に確かめたもの）と実例集の○×
  let OQ_SUBJ = Object.assign({}, SUBJ);
  const nJR = () => JR.length || D.jrCount || 0;
  function initData() {
    JR = D.jitsurei || [];
    JRMAP = Object.fromEntries(JR.map(j => [j.id, j]));
    OQ_SUBJ = Object.assign({}, SUBJ, JR.length ? { jr: '計画の実例' } : {});
    QMAP = Object.fromEntries(QS.map(q => [q.id, q]));
    OQ = [];
    QS.forEach(q => { if (!isMain(q)) return; q.choices.forEach((c, ci) => { if (c.tf === true || c.tf === false) OQ.push({ id: `oq:${q.id}-${ci}`, ver: q.ver, subject: q.subject, topic: q.topic, head: q.head || '', t: c.t, ans: c.tf, exp: c.exp, src: q.id, msrc: q.src || '', year: q.year }); }); });
    JR.forEach(j => (j.oq || []).forEach((x, k) => OQ.push({ id: `oq:jr-${j.id}-${k}`, ver: 1, subject: 'jr', topic: j.category || j.book, head: '計画の実例（' + (j.category || j.book) + '）', t: x.t, ans: x.ans, exp: x.exp, jr: j.id })));
    OQMAP = Object.fromEntries(OQ.map(x => [x.id, x]));
  }
  // 読む順：科目の問題（data_<科目>.js）を並行して読み、そろったら実例集（data_jr.js）を読む（回線を取り合わないように）
  let jrOk = false;
  const parts = (D.parts || []).filter(s => !document.querySelector(`script[src="data_${s}.js"]`));
  const loadPart = s => new Promise(res => {
    const el = document.createElement('script'); el.src = `data_${s}.js`; el.async = true;
    el.onload = () => res(); el.onerror = () => { loadErr.push(s); res(); };
    document.head.appendChild(el);
  });
  // ホームを描いて最初の表示が済んでから読み始める（大きなデータの実行で最初の表示が遅れないように）
  const painted = new Promise(r => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 300); });   // 裏のタブでは rAF が止まるので 0.3 秒でも始める
  const ready = painted.then(() => Promise.all(parts.filter(s => s !== 'jr').map(loadPart)))
    .then(() => { initData(); isReady = true; document.documentElement.dataset.subj = '1'; });
  const jrReady = ready.then(() => parts.includes('jr') ? loadPart('jr') : null)
    .then(() => { initData(); jrOk = true; document.documentElement.dataset.ready = loadErr.length ? 'error' : '1'; });
  const CH = D.chapters || {};   // 科目ごとの章（出題テーマ表のタグ順）
  const chOrder = (subj, list) => { const o = CH[subj] || []; return [...list].sort((a, b) => (o.indexOf(a) + 1 || 999) - (o.indexOf(b) + 1 || 999)); };
  // 出典：オリジナル（src なし）／過去問の論点（kakomon）／模試の論点（moshi）
  const SRC = { all: 'すべて', orig: 'オリジナル', kakomon: '過去問の論点', moshi: '模試の論点' };
  const srcOk = (v, st) => st.src === 'all' || (st.src === 'orig' ? !v : v === st.src);
  const TREND = D.trend || {};                    // {科目: {章: [kkYears の年ごとの出題数]}}（ronten.json の集計）
  const KKY = D.kkYears || [2022, 2023, 2024, 2025, 2026];
  const reiwa = y => y <= 2018 ? 'H' + (y - 1988) : y === 2019 ? 'R1' : 'R' + (y - 2018);
  // 頻出：直近 5 年すべてで出題があり、全年の合計が科目内で上位 3 割（同数は含める）の章
  const HOT = {};
  Object.entries(TREND).forEach(([s, T]) => {
    const tot = Object.values(T).map(v => v.reduce((a, b) => a + b, 0)).sort((a, b) => b - a);
    const th = tot[Math.max(0, Math.ceil(tot.length * 0.3) - 1)] || Infinity;
    HOT[s] = new Set(Object.keys(T).filter(t => T[t].slice(-5).every(n => n > 0) && T[t].reduce((a, b) => a + b, 0) >= th));
  });
  const hot = (s, t) => !!(HOT[s] && HOT[s].has(t));
  const KEY = 'k1q.v1';
  const APP_ID = 'k1q';
  const KEEP = 10;                                // 1 問の回答は直近 10 回だけ残し、古い分は回数にまとめる
  // 本試験の構成（R8）。基準点は年ごとに補正されるので参考値
  const EXAM = {
    count: { keikaku: 20, kankyo: 20, houki: 30, kouzou: 30, sekou: 25 },
    pass: { keikaku: 11, kankyo: 11, houki: 16, kouzou: 16, sekou: 13, total: 94 },
    passYear: 'R8',
  };
  const MOCKS = [
    { key: 'm1', title: '模試 第1枠（計画・環境設備）', subj: ['keikaku', 'kankyo'], min: 120 },
    { key: 'm2', title: '模試 第2枠（法規）', subj: ['houki'], min: 105 },
    { key: 'm3', title: '模試 第3枠（構造・施工）', subj: ['kouzou', 'sekou'], min: 165 },
    { key: 'mall', title: '模試 通し（125問）', subj: ['keikaku', 'kankyo', 'houki', 'kouzou', 'sekou'], min: 390 },
  ];
  const FONTS = { 小: 14, 中: 16, 大: 19 };
  const GOALS = [10, 20, 30];

  // ---------- 保存 ----------
  // hist の各回は [時刻, 正誤, 版, 自信]。自信は 1＝あり・0＝あやふや・無し＝選ばなかった（古い記録はすべて無し）
  // notes：問題 id → 自分のメモ（200 字まで）、numKnown：数値カード id → 1（覚えた）。revMax・ttsRate は設定
  const blank = () => ({ v: 1, hist: {}, bm: {}, session: null, oqs: null, font: '中', lastExport: 0, cardsKnown: {}, agg: {}, goal: 20, notes: {}, numKnown: {}, revMax: 30, ttsRate: 1 });
  let S;
  try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch (e) { S = blank(); }
  ['agg', 'notes', 'numKnown'].forEach(k => { if (!S[k] || typeof S[k] !== 'object') S[k] = {}; });
  const NOTE_MAX = 200;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { alert('記録を保存できませんでした（容量不足など）'); return false; } };
  // 古い回答を回数・正解数にまとめる（S.agg[id][版] = [回数, 正解数]）
  function compact(id) {
    const a = S.hist[id]; if (!a || a.length <= KEEP) return false;
    const old = a.splice(0, a.length - KEEP);
    const g = S.agg[id] = S.agg[id] || {};
    old.forEach(x => { const k = String(x[2]); const v = g[k] = g[k] || [0, 0]; v[0]++; if (x[1]) v[1]++; });
    return true;
  }
  const compactAll = () => { let ch = false; Object.keys(S.hist).forEach(id => { if (compact(id)) ch = true; }); return ch; };
  if (compactAll()) save();
  const applyFont = () => document.documentElement.style.setProperty('--fs', (FONTS[S.font] || 16) + 'px');
  applyFont();

  // ---------- 小物 ----------
  const $app = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const fmtTime = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(s).padStart(2, '0'); };
  const go = h => { location.hash = h; };
  const nl = s => esc(s).replace(/\n/g, '<br>');

  // 今の版の回答だけを見る（hist の直近分＋まとめた古い分）
  const attempts = q => (S.hist[q.id] || []).filter(a => a[2] === q.ver);
  const tally = q => { const a = attempts(q), g = (S.agg[q.id] || {})[q.ver] || [0, 0]; return { n: a.length + g[0], c: a.filter(x => x[1]).length + g[1] }; };
  const lastOk = q => { const a = attempts(q); return a.length ? a[a.length - 1][1] : null; };
  const isWrong = q => lastOk(q) === false;
  const isNew = q => tally(q).n === 0;
  // 答えた時点では自信は「選ばなかった」（3 つの値）。自信のボタンで同じ回（時刻が一致）に 4 つ目を足す
  const record = (q, ok) => { const t = Date.now(); (S.hist[q.id] = S.hist[q.id] || []).push([t, ok, q.ver]); compact(q.id); return t; };

  // ---------- 忘れる前の復習（間隔反復） ----------
  // 正解が続くほど間を空ける：1→3→7→14→30→60 日。60 日でも正解なら「覚えた」として出さない。
  // 間違い・「あやふや」の正解は翌日。同じ日に何度正解しても 1 回と数える。日は端末の暦日。版が変われば attempts が空になり数え直す
  const IV = [1, 3, 7, 14, 30, 60];
  const dayNo = t => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
  function dueDay(q) {   // 次に出す日（dayNo）。未解答は null、覚えたものは Infinity
    const a = attempts(q); if (!a.length) return null;
    let s = 0, sd = null;
    a.forEach(x => { const d = dayNo(x[0]); if (!x[1] || x[3] === 0) { s = 0; sd = null; } else if (sd !== d) { s++; sd = d; } });
    if (s > IV.length) return Infinity;
    return dayNo(a[a.length - 1][0]) + (s ? IV[s - 1] : 1);
  }
  // 復習の対象：科目の4択と一問一答（実例集は入れない）。期限の古い順
  function dueList() {
    const today = dayNo(Date.now()), L = [];
    QS.filter(isMain).concat(OQ.filter(x => !x.jr)).forEach(q => { const d = dueDay(q); if (d !== null && d <= today) L.push({ q, d }); });
    return L.sort((a, b) => a.d - b.d || (a.q.id < b.q.id ? -1 : 1));
  }
  const revMax = () => S.revMax || 30;

  function stat(list) {
    let tried = 0, ok = 0, n = 0, c = 0;
    list.forEach(q => { const t = tally(q); if (t.n) { tried++; if (lastOk(q)) ok++; } n += t.n; c += t.c; });
    return { total: list.length, tried, lastOk: ok, rate: pct(c, n), n };
  }
  const subjQs = s => QS.filter(q => q.subject === s && isMain(q));
  const subjStats = s => stat(subjQs(s));
  // ---------- 円グラフ（解いた量）：正解・間違い・まだ の 3 分け ----------
  // 直近の回答が正解→正解、false か 古い記録だけ（今の版の回答なし＝null）→間違い、記録なし→まだ
  function split(list) {
    let ok = 0, ng = 0, un = 0;
    list.forEach(q => { if (tally(q).n === 0) un++; else if (lastOk(q) === true) ok++; else ng++; });
    if (ok + ng + un !== list.length) console.warn('split: 数が合わない', ok, ng, un, list.length);
    return { ok, ng, un, total: list.length };
  }
  const PIE_C = { ok: '#1D4ED8', ng: '#93C5FD', un: '#E5E7EB', done: '#1D4ED8' };
  const PIE_L = { ok: '正解', ng: '間違い', un: 'まだ', done: '解いた' };
  // sp：{ok,ng,un,total} か {done,un,total}。弧は円周 100（pathLength）で、0 でない弧は最小 1.5（1 問でも見える）
  function pie(sp, size, name, cls, key) {
    const keys = ('done' in sp ? ['done', 'un'] : ['ok', 'ng', 'un']).filter(k => sp[k] > 0);
    const tot = sp.total || 0, done = 'done' in sp ? sp.done : sp.ok + sp.ng;
    let len = keys.map(k => Math.max(1.5, sp[k] / tot * 100));
    const over = len.reduce((a, x) => a + x, 0) - 100;
    if (over > 0) { const i = len.indexOf(Math.max(...len)); len[i] -= over; }
    const gap = keys.length > 1 ? 0.6 : 0;
    let acc = 0, arcs = '';
    keys.forEach((k, i) => {
      arcs += `<circle cx="18" cy="18" r="15.9" pathLength="100" fill="none" stroke="${PIE_C[k]}" stroke-width="4" data-k="${k}" data-len="${len[i].toFixed(2)}" stroke-dasharray="${Math.max(0.3, len[i] - gap).toFixed(2)} ${(100 - len[i] + gap).toFixed(2)}" stroke-dashoffset="${(25 - acc).toFixed(2)}"/>`;
      acc += len[i];
    });
    if (!tot || !keys.length) arcs = `<circle cx="18" cy="18" r="15.9" fill="none" stroke="${PIE_C.un}" stroke-width="4"/>`;
    const p = tot ? Math.round(done / tot * 100) : 0;
    const aria = `${name} ` + ('done' in sp ? `解いた ${sp.done}・まだ ${sp.un}` : `正解 ${sp.ok}・間違い ${sp.ng}・まだ ${sp.un}`) + `、${tot}問中`;
    const da = Object.entries(sp).map(([k, v]) => ` data-${k}="${v}"`).join('');
    return `<figure class="pie ${cls || ''}"${key ? ` data-s="${key}"` : ''}><svg viewBox="0 0 36 36" width="${size}" height="${size}" role="img" aria-label="${esc(aria)}"${da}>${arcs}` +
      `<text x="18" y="19.6" text-anchor="middle" class="pp">${done && !p ? '1%未満' : p + '%'}</text></svg>` +
      `<figcaption><b>${esc(name)}</b><span>${done}/${tot}問</span></figcaption></figure>`;
  }
  const pieLegend = sp => `<ul class="plg">` + ('done' in sp ? ['done', 'un'] : ['ok', 'ng', 'un']).map(k => `<li><i style="background:${PIE_C[k]}"></i>${PIE_L[k]} <b>${sp[k]}</b></li>`).join('') + `</ul>`;
  // 科目ファイルを読む前の仮の数（data.js の問題数と記録の id から）。読み終えたら描き直す
  function roughStats(s) {
    let tried = 0, n = 0, c = 0;
    Object.entries(S.hist).forEach(([id, a]) => { if (!id.startsWith(s + '-') || !a.length) return; tried++; n += a.length; c += a.filter(x => x[1]).length; });
    Object.entries(S.agg).forEach(([id, g]) => { if (!id.startsWith(s + '-')) return; Object.values(g).forEach(v => { n += v[0]; c += v[1]; }); });
    const total = ((D.stats || {})[s] || {}).n || 0;
    return { total, tried: Math.min(tried, total), rate: pct(c, n), n };
  }
  const srcTag = q => q.auto ? '作品カード' : q.jr ? '実例集' : q.msrc === 'kakomon' || q.src === 'kakomon' ? reiwa(q.year) + ' 出題の論点' : (q.msrc || q.src) === 'moshi' ? '模試の論点' : 'オリジナル';

  // ---------- 日ごとの記録（hist の時刻＝端末の日付） ----------
  const dk = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function dayCounts() { const m = {}; for (const a of Object.values(S.hist)) for (const x of a) { const k = dk(x[0]); m[k] = (m[k] || 0) + 1; } return m; }
  function daysInfo() {
    const m = dayCounts(), now = new Date(), today = dk(now);
    const back = (d, n) => { const x = new Date(d); x.setDate(x.getDate() - n); return x; };
    let streak = 0, d = m[today] ? now : back(now, 1);
    while (m[dk(d)]) { streak++; d = back(d, 1); }
    const wd = (now.getDay() + 6) % 7;   // 月曜はじまり
    let week = 0; for (let i = 0; i <= wd; i++) if (m[dk(back(now, i))]) week++;
    const keys = Object.keys(m).sort(); let best = 0, run = 0, prev = null;
    keys.forEach(k => { const t = new Date(k + 'T12:00:00'); run = prev && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1; prev = t; best = Math.max(best, run); });
    const bestDay = Math.max(0, ...keys.filter(k => k !== today).map(k => m[k]));
    return { today: m[today] || 0, streak, week, best, bestDay, days: keys.length, map: m };
  }

  // ---------- セッション ----------
  function startSession(opt) {
    const qids = opt.qids;
    if (!qids.length) { alert('該当する問題がありません'); return; }
    const order = {};
    qids.forEach(id => { order[id] = shuffle([0, 1, 2, 3]); });
    S.session = {
      title: opt.title, mock: !!opt.mock, mockKey: opt.mockKey || null, qids, order, idx: 0,
      picks: {}, revealed: {}, limitSec: (opt.min || 0) * 60, elapsed: 0, done: false, started: Date.now(),
      d0: daysInfo(),
    };
    save(); go('#/quiz');
  }

  function pickQuestions(pool, n) {
    // 新しい・間違えた問題を少し優先しつつ無作為に
    const w = shuffle(pool).sort((a, b) => score(b) - score(a) + (Math.random() - 0.5) * 1.5);
    return (n ? w.slice(0, n) : w).map(q => q.id);
    function score(q) { return isWrong(q) ? 1 : isNew(q) ? 0.6 : 0; }
  }
  // 今日の10問：復習の期限が来た4択 4・間違い 3・未解答 3。重なったら同じ区分の次を取り、足りない分は
  // 復習→間違い→未解答の順に他の区分で埋め、それでも足りなければ残りから
  function todayIds() {
    const all = QS.filter(isMain), today = dayNo(Date.now());
    const R = all.map(q => ({ q, d: dueDay(q) })).filter(x => x.d !== null && x.d <= today).sort((a, b) => a.d - b.d).map(x => x.q);
    const W = shuffle(all.filter(isWrong)), N = shuffle(all.filter(isNew));
    const ids = new Set();
    const take = (L, n) => { let k = 0; for (const q of L) { if (k >= n || ids.size >= 10) break; if (!ids.has(q.id)) { ids.add(q.id); k++; } } };
    take(R, 4); take(W, 3); take(N, 3);
    [R, W, N].forEach(L => take(L, 10));
    shuffle(all).forEach(q => { if (ids.size < 10) ids.add(q.id); });
    return shuffle([...ids]);
  }
  const startOq = (title, ids, subj) => { S.oqs = { title, subj: subj || 'all', ids, idx: 0, picks: {}, d0: daysInfo() }; save(); go('#/oq'); };

  function startMock(key) {
    const m = MOCKS.find(x => x.key === key);
    let qids = [], short = [];
    m.subj.forEach(s => {
      const pool = subjQs(s);
      const need = EXAM.count[s];
      if (pool.length < need) short.push(`${SUBJ[s]} ${pool.length}/${need}`);
      qids = qids.concat(shuffle(pool).slice(0, need).map(q => q.id));
    });
    if (short.length && !confirm('問題が足りない科目があります：' + short.join('、') + '\nあるだけで始めますか？')) return;
    startSession({ title: m.title, mock: true, mockKey: key, qids, min: m.min });
  }
  const sesActive = () => S.session && !S.session.done ? S.session : null;
  const oqsActive = () => S.oqs && S.oqs.ids && S.oqs.idx < S.oqs.ids.length ? S.oqs : null;
  const bind = () => { $app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go)); };
  const meter = p => `<span class="meter"><i style="width:${p}%"></i></span>`;

  // ---------- 画面：ホーム ----------
  function tilesHtml() {
    return `<div class="tiles">` + Object.keys(SUBJ).map(s => {
      const st = isReady ? subjStats(s) : roughStats(s);
      return `<button class="tile" data-go="#/ch/${s}"><span class="tn">${esc(SUBJ[s])}</span>
        <span class="tm">${st.tried}<small>/${st.total}問</small><span class="tr">${st.n ? st.rate + '%' : '—'}</span></span>${meter(pct(st.tried, st.total))}</button>`;
    }).join('') + `</div>`;
  }
  function viewHome() {
    const ses = sesActive(), oqs = !ses && oqsActive();
    const di = daysInfo();
    const all = QS.filter(isMain);
    const allSt = isReady ? stat(all.concat(OQ)) : Object.keys(SUBJ).map(roughStats).reduce((a, x) => ({ n: a.n + x.n, c: a.c + x.n * x.rate / 100 }), { n: 0, c: 0 });
    if (!isReady) allSt.rate = pct(allSt.c, allSt.n);
    const st0 = D.stats || {};
    const nQ = isReady ? all.length : Object.values(st0).reduce((a, x) => a + x.n, 0);
    const nOQ = isReady ? OQ.length : Object.values(st0).reduce((a, x) => a + x.oq, 0) + (D.jrOq || 0);
    const goal = S.goal || 20;
    const histN = Object.keys(S.hist).length;
    const needExport = histN > 0 && Date.now() - (S.lastExport || 0) > 14 * 864e5;
    let h = `<section class="today"><div class="th"><span>今日の学習</span><span class="tdate">${new Date().toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' })}</span></div>`;
    if (ses || oqs) {
      const x = ses || oqs, n = ses ? ses.qids.length : oqs.ids.length, k = ses ? Object.keys(ses.picks).length : oqs.idx;
      h += `<button class="go-btn" id="todayBtn" data-act="resume"><b>続きから</b><span>${esc(x.title)}　${k}/${n}問</span></button>
        <div class="tlinks"><button class="lnk" data-act="discard">途中をやめる</button></div>`;
    } else {
      h += `<button class="go-btn" id="todayBtn" data-act="today"><b>今日の10問</b><span>復習 4・間違い 3・まだ解いていない問題 3</span></button>`;
    }
    const nDue = isReady ? dueList().length : null;
    h += `<div class="tline"><span><b>今週 ${di.week}日</b>${di.streak >= 2 ? `<small>（${di.streak}日つづけて）</small>` : ''}</span>
      <span>今日 <b>${di.today}</b>/${goal}問</span>${nDue === null ? '' : `<a class="trev" href="#/review">復習 <b>${nDue}</b>問</a>`}<span>正答率 <b>${allSt.n ? allSt.rate + '%' : '—'}</b></span></div>
      ${meter(Math.min(100, pct(di.today, goal)))}
      <p class="tnote">${di.today >= goal ? `<span class="done">今日の目標 ${goal}問 を達成しました。</span>` : `目標は 1 日に解く数の合計（4択と一問一答、設定で 10・20・30）。今日の10問は 1 回分です。`}</p></section>`;
    {   // 解いた量の円（4択全体）。読み込み前は 解いた／まだ の 2 分け
      let sp;
      if (isReady) sp = split(all);
      else { const r = Object.keys(SUBJ).map(roughStats); const t = r.reduce((x, y) => x + y.total, 0), d = r.reduce((x, y) => x + y.tried, 0); sp = { done: d, un: t - d, total: t }; }
      h += `<div class="pieh" id="pieHome">${pie(sp, 96, '4択', 'pbig')}${pieLegend(sp)}</div>`;
    }
    h += `<h2>科目<span class="h2s">解いた数／問題数・正答率</span></h2>` + tilesHtml();
    const nW = isReady ? all.filter(isWrong).length : null;
    const kk = nOQ;
    h += `<h2>ほかの学び方</h2><div class="minis">
      <button class="mini" data-go="#/oqhome"><b>一問一答</b><span>${kk}問</span></button>
      <button class="mini" data-go="#/trend"><b>過去問の傾向</b><span>${reiwa(KKY[0])}〜${reiwa(KKY[KKY.length - 1])}</span></button>
      <button class="mini" data-go="#/year"><b>年度別に解く</b><span>${KKY.length}年分</span></button>
      <button class="mini" data-go="#/mock"><b>模試</b><span>本番の時間で</span></button>
      ${nJR() ? `<button class="mini" data-go="#/jr"><b>実例集</b><span>${nJR()}件</span></button>` : ''}
      <button class="mini" data-go="#/num"><b>数値カード</b><span>${D.numCount || 0}枚</span></button>
      ${canSpeak() ? `<button class="mini" data-go="#/listen"><b>聞いて覚える</b><span>一問一答を読み上げ</span></button>` : ''}
      <button class="mini" data-go="#/review"><b>復習</b><span>${nW === null ? '間違い・未解答' : `今日 ${nDue}問・間違い ${nW}問`}</span></button></div>`;
    if (needExport) h += `<div class="note">記録の控えを ${S.lastExport ? '14 日以上' : 'まだ'} 書き出していません。<a href="#/settings">設定</a>から書き出せます。</div>`;
    h += `<p class="small foot">4択 ${nQ} 問・一問一答 ${nOQ} 問${nJR() ? `・実例 ${nJR()} 件` : ''}。問題はすべてオリジナルの文です（過去問・模試は論点だけ使用）。法令は ${esc(D.lawDate || '')} 施行のものを基準にしています。</p>`;
    $app.innerHTML = h; bind();
    const tb = $app.querySelector('#todayBtn');
    tb.onclick = () => ready.then(() => { if (ses) go('#/quiz'); else if (oqs) go('#/oq'); else startSession({ title: '今日の10問', qids: todayIds() }); });
    const d = $app.querySelector('[data-act=discard]'); if (d) d.onclick = () => {
      if (!confirm('途中の回答を破棄しますか？（解答済みの記録は残ります）')) return;
      if (ses) S.session = null; else S.oqs = null; save(); render();
    };
  }
  function viewSubjects() {
    let h = `<h1>科目</h1>` + tilesHtml();
    h += `<h2>一問一答（○×）</h2>` + oqRows();
    $app.innerHTML = h; bind();
  }
  function oqRows() {
    return `<div class="rows">` + Object.keys(OQ_SUBJ).map(s => {
      const L = OQ.filter(x => x.subject === s); if (!L.length) return '';
      const st = stat(L);
      return `<button class="row" data-go="#/oqset/${s}"><span class="name">${esc(OQ_SUBJ[s])}</span><span class="num">${st.tried}/${L.length}問　${st.n ? st.rate + '%' : '—'}</span>${meter(pct(st.tried, L.length))}</button>`;
    }).join('') + `</div>`;
  }
  function viewOqHome() { $app.innerHTML = `<p class="crumb"><a href="#/">ホーム</a></p><h1>一問一答（○×）</h1><p class="muted">4択の肢を 1 つずつ ○× で解きます。</p>` + oqRows(); bind(); }
  function viewMockList() {
    let h = `<p class="crumb"><a href="#/">ホーム</a></p><h1>模試</h1><p class="muted">本試験と同じ問題数・時間で解き、最後にまとめて採点します。合否の目安は ${EXAM.passYear} の基準点（参考値）。</p><div class="rows">`;
    MOCKS.forEach(m => { const n = m.subj.reduce((a, s) => a + EXAM.count[s], 0); h += `<button class="row" data-mock="${m.key}"><span class="name">${esc(m.title)}</span><span class="num">${n}問・${fmtTime(m.min * 60)}</span></button>`; });
    h += `</div><p class="small">過去の出題年ごとの 1 回分は <a href="#/year">年度別に解く</a> から。</p>`;
    $app.innerHTML = h;
    $app.querySelectorAll('[data-mock]').forEach(b => b.onclick = () => startMock(b.dataset.mock));
  }
  function viewReview() {
    const all = QS.filter(isMain);
    const nW = all.filter(isWrong).length, nN = all.filter(isNew).length, nB = all.filter(q => S.bm[q.id]).length;
    const oW = OQ.filter(isWrong).length;
    // 今日の復習：N は上限をかける前の数。一覧は上限まで出し、残りは「ほか M 問」
    const due = dueList(), cap = revMax(), shown = due.slice(0, cap), rest = due.length - shown.length;
    const d4 = shown.filter(x => !x.q.id.startsWith('oq:')), dO = shown.filter(x => x.q.id.startsWith('oq:'));
    const today = dayNo(Date.now());
    let h = `<h1>復習</h1><h2 id="revh">今日の復習 <span class="rvn">${due.length}</span>問</h2>`;
    if (!due.length) h += `<p class="empty">今日、期限が来た問題はありません。解いた問題は 1・3・7・14・30・60 日の間をあけてここに出ます。</p>`;
    else {
      h += `<p class="small">正解が続くほど間をあけて出します（1→3→7→14→30→60 日）。間違えた問題と「あやふや」で正解した問題は翌日に出ます。</p>
        <div class="btns">${d4.length ? `<button class="btn pri" id="rv4">4択の復習（${d4.length}問）</button>` : ''}${dO.length ? `<button class="btn${d4.length ? '' : ' pri'}" id="rvO">一問一答の復習（${dO.length}問）</button>` : ''}</div>
        <div class="rows" id="duelist">` + shown.map(({ q, d }) => {
          const o = q.id.startsWith('oq:');
          return `<div class="row drow" data-id="${esc(q.id)}"><span class="num">${o ? '一問一答' : '4択'}</span><span class="name">${esc((o ? q.t : q.stem).slice(0, 40))}…<br><span class="small">${esc((o ? OQ_SUBJ[q.subject] : SUBJ[q.subject]) + '・' + q.topic)}</span></span><span class="num">${d < today ? `${today - d}日遅れ` : '今日'}</span></div>`;
        }).join('') + `</div>` + (rest ? `<p class="small" id="revrest">ほか ${rest} 問（1 日の上限 ${cap} 問は<a href="#/settings">設定</a>で変えられます）</p>` : '');
    }
    const nNote = Object.keys(S.notes).filter(id => id.startsWith('oq:') ? OQMAP[id] : QMAP[id]).length;
    h += `<h2>4択</h2><div class="rows">
      <button class="row" data-go="#/setup/all/wrong"><span class="name">間違えた問題</span><span class="num">${nW}問</span></button>
      <button class="row" data-go="#/setup/all/new"><span class="name">まだ解いていない問題</span><span class="num">${nN}問</span></button>
      <button class="row" data-go="#/setup/all/bm"><span class="name">ブックマーク</span><span class="num">${nB}問</span></button></div>
      <h2>一問一答</h2><div class="rows"><button class="row" data-go="#/oqset/all/wrong"><span class="name">間違えた問題</span><span class="num">${oW}問</span></button></div>
      <h2>メモ</h2><div class="rows"><button class="row" data-go="#/notes"><span class="name">メモを付けた問題</span><span class="num">${nNote}問</span></button></div>`;
    $app.innerHTML = h; bind();
    const r4 = $app.querySelector('#rv4'); if (r4) r4.onclick = () => startSession({ title: '今日の復習（4択）', qids: d4.map(x => x.q.id) });
    const rO = $app.querySelector('#rvO'); if (rO) rO.onclick = () => startOq('今日の復習（一問一答）', dO.map(x => x.q.id));
  }
  // メモを付けた問題（メモは esc して出す）
  function viewNotes() {
    const L = Object.entries(S.notes).map(([id, t]) => ({ id, t, o: id.startsWith('oq:'), q: id.startsWith('oq:') ? OQMAP[id] : QMAP[id] })).filter(x => x.q);
    const q4 = L.filter(x => !x.o), qO = L.filter(x => x.o);
    let h = `<p class="crumb"><a href="#/review">復習</a></p><h1>メモを付けた問題</h1>`;
    if (!L.length) h += `<p class="empty">まだメモはありません。問題を解いたあと、解説の下の「自分のメモ」に書けます。</p>`;
    else {
      h += `<div class="btns">${q4.length ? `<button class="btn pri" id="n4">4択を解く（${q4.length}問）</button>` : ''}${qO.length ? `<button class="btn" id="nO">一問一答を解く（${qO.length}問）</button>` : ''}</div><div class="rows" id="notelist">`;
      h += L.map(x => `<div class="row nrow"><span class="name"><span class="small">${x.o ? '一問一答' : '4択'}・${esc((x.o ? OQ_SUBJ[x.q.subject] : SUBJ[x.q.subject]) || '')}・${esc(x.q.topic)}</span><br>${esc((x.o ? x.q.t : x.q.stem).slice(0, 60))}…<span class="ntx">${esc(x.t)}</span></span></div>`).join('') + `</div>`;
    }
    $app.innerHTML = h;
    const a = $app.querySelector('#n4'); if (a) a.onclick = () => startSession({ title: 'メモを付けた問題（4択）', qids: shuffle(q4.map(x => x.id)) });
    const b = $app.querySelector('#nO'); if (b) b.onclick = () => startOq('メモを付けた問題（一問一答）', shuffle(qO.map(x => x.id)));
  }

  // ---------- 画面：出題設定 ----------
  const segHtml = (k, obj, cur) => `<div class="seg" data-k="${k}">` + Object.entries(obj).map(([v, t]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${t}</button>`).join('') + `</div>`;
  function viewSetup(subj, filt, topic0) {
    const isCard = subj === 'card';
    const base = isCard ? QS.filter(q => q.auto) : subj === 'jr' ? QS.filter(q => q.jr) : subj === 'all' ? QS.filter(isMain) : QS.filter(q => q.subject === subj && isMain(q));
    const st = { count: 10, filt: filt || 'all', topic: topic0 || '', src: 'all' };
    const topics = chOrder(subj, [...new Set(base.map(q => q.topic))]);
    const kinds = new Set(base.map(q => q.src || ''));
    const title = isCard ? '作品カード問題' : subj === 'jr' ? '計画の実例集' : subj === 'all' ? '全科目' : SUBJ[subj];
    const FL = { all: 'すべて', wrong: '間違えた', new: '未回答', bm: 'ブックマーク' };
    const pool = () => base.filter(q => (!st.topic || q.topic === st.topic) && srcOk(q.src, st) &&
      (st.filt === 'all' || (st.filt === 'wrong' && isWrong(q)) || (st.filt === 'new' && isNew(q)) || (st.filt === 'bm' && S.bm[q.id])));
    const back = SUBJ[subj] ? '#/ch/' + subj : subj === 'all' ? '#/review' : '#/';
    const draw = () => {
      const p = pool();
      let h = `<p class="crumb"><a href="${back}">${SUBJ[subj] ? esc(SUBJ[subj]) : subj === 'all' ? '復習' : 'ホーム'}</a></p><h1>${esc(title)}${st.topic ? `<small>${esc(st.topic)}</small>` : ''}</h1>`;
      h += `<div class="lbl">出題数</div>` + segHtml('count', { 10: '10', 20: '20', 0: '全部' }, st.count);
      h += `<div class="lbl">対象</div>` + segHtml('filt', FL, st.filt);
      if (kinds.size > 1) h += `<div class="lbl">出典</div>` + segHtml('src', SRC, st.src);
      if (topics.length > 1) {
        h += `<div class="lbl">分野</div><select id="topic"><option value="">すべての分野</option>` +
          topics.map(t => `<option ${st.topic === t ? 'selected' : ''}>${esc(t)}</option>`).join('') + `</select>`;
      }
      h += `<p class="muted cnt">該当 ${p.length} 問</p>`;
      h += `<div class="btns"><button class="btn pri wide" id="start" ${p.length ? '' : 'disabled'}>始める</button></div>`;
      if (!p.length) h += `<p class="empty">${st.filt === 'wrong' ? '間違えた問題はありません。' : st.filt === 'bm' ? 'ブックマークした問題はありません。' : st.filt === 'new' ? 'すべて解きました。' : '問題がありません。'}</p>`;
      $app.innerHTML = h;
      $app.querySelectorAll('.seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () => {
        st[seg.dataset.k] = seg.dataset.k === 'count' ? +b.dataset.v : b.dataset.v; draw();
      }));
      const ts = $app.querySelector('#topic'); if (ts) ts.onchange = () => { st.topic = ts.value; draw(); };
      $app.querySelector('#start').onclick = () => startSession({ title: title + (st.topic ? '・' + st.topic : '') + (st.filt !== 'all' ? '・' + FL[st.filt] : ''), qids: pickQuestions(p, st.count) });
    };
    draw();
  }

  // ---------- 画面：章の一覧 ----------
  function viewChapters(subj) {
    if (!SUBJ[subj]) { go('#/'); return; }
    const qs = subjQs(subj);
    const oqs = OQ.filter(x => x.subject === subj);
    const tags = chOrder(subj, [...new Set(qs.map(q => q.topic).concat(oqs.map(x => x.topic)))]);
    const all = stat(qs), ao = stat(oqs);
    let h = `<p class="crumb"><a href="#/">ホーム</a></p><h1>${esc(SUBJ[subj])}</h1>`;
    h += `<div class="sum"><div><b>${all.tried}</b><small>/${qs.length}</small><span>4択 解いた</span></div><div><b>${all.n ? all.rate + '%' : '—'}</b><span>正答率</span></div><div><b>${ao.tried}</b><small>/${oqs.length}</small><span>一問一答</span></div></div>`;
    h += `<div class="btns"><a class="btn pri" href="#/setup/${subj}">全章から4択</a><a class="btn" href="#/oqset/${subj}">全章から一問一答</a></div><p class="small"><a href="#/trend/${subj}">${esc(SUBJ[subj])}の過去問の傾向（${reiwa(KKY[0])}〜${reiwa(KKY[KKY.length - 1])}）を見る</a></p>`;
    h += `<h2>章ごとに学ぶ</h2><div class="chs">`;
    tags.forEach((t, i) => {
      const q4 = qs.filter(q => q.topic === t), o = oqs.filter(x => x.topic === t), s4 = stat(q4);
      const ms = q4.filter(q => q.src === 'moshi').length, kk = q4.filter(q => q.src === 'kakomon').length;
      const e = encodeURIComponent(t);
      h += `<div class="ch"><div class="chh"><span class="chn">${i + 1}</span><span class="name">${esc(t)}</span>${hot(subj, t) ? '<span class="hot">頻出</span>' : ''}</div>` +
        `<div class="chm">4択 ${q4.length}問${kk || ms ? `（${[kk ? `過去問の論点 ${kk}` : '', ms ? `模試の論点 ${ms}` : ''].filter(Boolean).join('・')}）` : ''}・解いた ${s4.tried}・正答率 ${s4.n ? s4.rate + '%' : '—'}<br>一問一答 ${o.length}問</div>` +
        meter(q4.length ? pct(s4.tried, q4.length) : 0) +
        `<div class="btns">${q4.length ? `<a class="btn sm" href="#/setup/${subj}/t/${e}">4択</a>` : ''}${o.length ? `<a class="btn sm" href="#/oqset/${subj}/t/${e}">一問一答</a>` : ''}</div></div>`;
    });
    h += `</div>`;
    $app.innerHTML = h;
  }

  // ---------- 画面：過去問の傾向 ----------
  function viewTrend(subj) {
    const subs = Object.keys(SUBJ).filter(s => TREND[s]);
    if (!subs.length) { $app.innerHTML = `<h1>過去問の傾向</h1><p class="empty">傾向のデータがありません。</p>`; return; }
    if (!TREND[subj]) subj = subs[0];
    const T = TREND[subj];
    const rows = chOrder(subj, Object.keys(T));
    const max = Math.max(1, ...rows.flatMap(t => T[t]));
    const tot = KKY.map((y, i) => rows.reduce((a, t) => a + T[t][i], 0));
    let h = `<p class="crumb"><a href="#/">ホーム</a></p><h1>過去問の傾向</h1>`;
    h += `<div class="seg" id="ts">` + subs.map(s => `<button data-v="${s}" class="${s === subj ? 'on' : ''}">${esc(SUBJ[s])}</button>`).join('') + `</div>`;
    h += `<p class="muted">本試験 ${reiwa(KKY[0])}〜${reiwa(KKY[KKY.length - 1])} の${esc(SUBJ[subj])}で、章ごとに出た問題の数。色が濃いほど多い。<span class="hot">頻出</span>＝直近 5 年すべてで出題があり、${KKY.length} 年の合計が科目内で上位 3 割の章。</p>`;
    h += `<div class="tw"><table class="trend"><thead><tr><th>章</th>${KKY.map(y => `<th>${reiwa(y)}</th>`).join('')}<th></th></tr></thead><tbody>`;
    rows.forEach(t => {
      h += `<tr data-t="${esc(t)}"><td class="tn">${esc(t)}${hot(subj, t) ? ' <span class="hot">頻出</span>' : ''}</td>` + T[t].map(n => {
        const a = n ? 0.12 + 0.78 * n / max : 0;
        return `<td class="hc" style="${n ? `background:rgba(29,78,216,${a.toFixed(2)});${a > 0.5 ? 'color:#fff' : ''}` : ''}">${n || ''}</td>`;
      }).join('') + `<td class="go"><a href="#/setup/${subj}/t/${encodeURIComponent(t)}">解く</a></td></tr>`;
    });
    h += `</tbody><tfoot><tr><td>計</td>${tot.map(n => `<td>${n}</td>`).join('')}<td></td></tr></tfoot></table></div>`;
    h += `<p class="small">分野は本アプリの章に寄せて数えています。「解く」はその章の4択（オリジナル・過去問の論点・模試の論点）を出します。</p>`;
    $app.innerHTML = h;
    $app.querySelectorAll('#ts button').forEach(b => b.onclick = () => go('#/trend/' + b.dataset.v));
  }

  // ---------- 画面：年度別 ----------
  const kkOf = (y, s) => QS.filter(q => q.src === 'kakomon' && q.year === y && isMain(q) && (!s || q.subject === s)).sort((a, b) => a.id < b.id ? -1 : 1);
  const yearFull = y => Object.keys(EXAM.count).every(s => kkOf(y, s).length >= EXAM.count[s]);
  function viewYear() {
    let h = `<p class="crumb"><a href="#/">ホーム</a></p><h1>年度別に解く</h1><p class="muted">その年の本試験で問われた論点で作った問題（文はオリジナル）。5 科目そろった年は 1 回分を本番の時間で解けます。</p>`;
    [...KKY].reverse().forEach(y => {
      const full = yearFull(y);
      const tot = kkOf(y).length;
      h += `<section class="yr"><div class="yh"><b>${reiwa(y)}（${y}）</b><span class="muted">${tot}問</span></div>`;
      if (full) h += `<button class="btn pri wide" data-full="${y}">${reiwa(y)} の論点で 1 回分（${kkOf(y).length}問・${fmtTime(390 * 60)}）</button>`;
      h += `<div class="ys">` + Object.keys(SUBJ).map(s => { const n = kkOf(y, s).length; return `<button class="btn sm" data-y="${y}" data-s="${s}" ${n ? '' : 'disabled'}>${esc(SUBJ[s])} ${n}問</button>`; }).join('') + `</div>`;
      if (!full) h += `<p class="small">${tot ? 'まだ全科目そろっていないので、科目ごとに解けます。' : '準備中です。'}</p>`;
      h += `</section>`;
    });
    $app.innerHTML = h;
    $app.querySelectorAll('[data-full]').forEach(b => b.onclick = () => {
      const y = +b.dataset.full;
      startSession({ title: `${reiwa(y)} の論点・1回分`, mock: true, mockKey: 'y' + y, qids: Object.keys(SUBJ).flatMap(s => kkOf(y, s).map(q => q.id)), min: 390 });
    });
    $app.querySelectorAll('[data-y]').forEach(b => b.onclick = () => {
      const y = +b.dataset.y, s = b.dataset.s;
      startSession({ title: `${reiwa(y)} の論点・${SUBJ[s]}`, qids: kkOf(y, s).map(q => q.id) });
    });
  }

  // ---------- 画面：解答 ----------
  let timerId = null;
  function viewQuiz() {
    const ses = S.session;
    if (!ses) { go('#/'); return; }
    if (ses.done) { go('#/result'); return; }
    const q = QMAP[ses.qids[ses.idx]];
    if (!q) { // 問題が消えた
      ses.qids.splice(ses.idx, 1); if (ses.idx >= ses.qids.length) ses.idx = Math.max(0, ses.qids.length - 1);
      save(); if (!ses.qids.length) { S.session = null; save(); go('#/'); } else render(); return;
    }
    const ord = ses.order[q.id] || [0, 1, 2, 3];
    const pick = ses.picks[q.id];
    const shown = !ses.mock && ses.revealed[q.id];
    const n = ses.qids.length, i = ses.idx;
    let h = `<div class="qtop"><a class="quit" href="#/">中断</a><span class="qt">${esc(ses.title)}</span><span class="qn">${i + 1}/${n}</span>${ses.mock ? `<span class="timer" id="timer"></span>` : ''}</div>`;
    h += `<div class="progress"><i style="width:${pct(ses.mock ? Object.keys(ses.picks).length : i + (shown ? 1 : 0), n)}%"></i></div>`;
    h += `<div class="qmeta"><span class="tag">${esc(srcTag(q))}</span><span class="tp">${esc(q.auto ? '計画' : q.jr ? '計画の実例' : SUBJ[q.subject])}・${esc(q.topic)}</span>
      <button class="mark ${S.bm[q.id] ? 'on' : ''}" id="bm">${S.bm[q.id] ? 'ブックマーク中' : 'ブックマーク'}</button></div>`;
    h += `<p class="stem">${nl(q.stem)}</p>`;
    if (q.fig) h += `<div class="fig"><img src="fig/${esc(q.fig)}" alt="図"></div>`;
    h += `<ol class="choices">`;
    ord.forEach((ci, k) => {
      const c = q.choices[ci];
      let cls = '';
      if (shown) cls = c.ans ? 'ok' : (pick === ci ? 'ng' : 'dim');
      else if (pick === ci) cls = 'sel';
      h += `<li><button class="choice ${cls}" data-ci="${ci}" ${shown ? 'disabled' : ''}><span class="no">${k + 1}</span><span class="ct">${esc(c.t)}</span></button></li>`;
    });
    h += `</ol>`;
    if (shown) {
      const ok = q.choices[pick] && q.choices[pick].ans;
      h += `<div class="verdict ${ok ? 'ok' : 'ng'}"><span class="mk">${ok ? '○' : '×'}</span><span class="vt">${ok ? '正解' : '不正解'}</span><span class="va">（正答 ${ord.findIndex(ci => q.choices[ci].ans) + 1}）</span></div>`;
      h += confHtml(q.id) + kaisetsuHtml(q, ord, true) + noteHtml(q.id);
    }
    h += `<div class="qnav">
      <button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>前へ</button>
      ${ses.mock ? `<button class="btn" id="list">一覧</button>` : ''}
      ${i < n - 1 ? `<button class="btn pri" id="next" ${!ses.mock && !shown ? 'data-skip="1"' : ''}>${!ses.mock && !shown ? 'とばす' : '次へ'}</button>` : `<button class="btn pri" id="finish">${ses.mock ? '採点する' : '結果を見る'}</button>`}
    </div>`;
    if (ses.mock && ses.showList) {
      h += `<h2>解答状況</h2><div class="seg jump">` + ses.qids.map((id, k) => `<button data-jump="${k}" class="${k === i ? 'on' : ''}">${k + 1}${ses.picks[id] !== undefined ? '' : '・'}</button>`).join('') + `</div><p class="small">「・」は未解答</p>`;
    }
    $app.innerHTML = h;
    if (!render.keepScroll) window.scrollTo(0, 0);
    render.keepScroll = false;

    $app.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      const ci = +b.dataset.ci;
      ses.picks[q.id] = ci;
      if (!ses.mock) { ses.revealed[q.id] = true; justAns = { id: q.id, t: record(q, !!q.choices[ci].ans) }; }
      save(); render.keepScroll = true; render();
      if (!ses.mock) { const v = $app.querySelector('.verdict'); if (v) { const r = v.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 90) window.scrollBy(0, r.top - Math.min(innerHeight * 0.35, 220)); } }
    });
    bindConf(q.id); bindNote(q.id);
    $app.querySelector('#bm').onclick = () => { if (S.bm[q.id]) delete S.bm[q.id]; else S.bm[q.id] = 1; save(); render.keepScroll = true; render(); };
    $app.querySelector('#prev').onclick = () => { ses.idx--; justAns = null; save(); render(); };
    const nx = $app.querySelector('#next'); if (nx) nx.onclick = () => { ses.idx++; justAns = null; save(); render(); };
    const ls = $app.querySelector('#list'); if (ls) ls.onclick = () => { ses.showList = !ses.showList; save(); render.keepScroll = true; render(); };
    $app.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => { ses.idx = +b.dataset.jump; justAns = null; save(); render(); });
    const fi = $app.querySelector('#finish'); if (fi) fi.onclick = () => finish();

    if (ses.mock) {
      const el = $app.querySelector('#timer');
      const tick = () => {
        const left = ses.limitSec - ses.elapsed;
        el.textContent = (left >= 0 ? '残り ' : '超過 ') + fmtTime(Math.abs(left));
        el.classList.toggle('over', left < 0);
      };
      tick();
      clearInterval(timerId);
      timerId = setInterval(() => {
        if (document.hidden) return;
        ses.elapsed++; tick(); if (ses.elapsed % 5 === 0) save();
      }, 1000);
    }
  }

  function finish() {
    const ses = S.session;
    if (ses.mock) {
      const un = ses.qids.filter(id => ses.picks[id] === undefined).length;
      if (un && !confirm(`未解答が ${un} 問あります。採点しますか？`)) return;
      ses.qids.forEach(id => { const q = QMAP[id]; if (q && ses.picks[id] !== undefined) record(q, !!q.choices[ses.picks[id]].ans); });
    } else {
      const un = ses.qids.filter(id => !ses.revealed[id]).length;
      if (un && !confirm(`まだ解いていない問題が ${un} 問あります。終えますか？`)) return;
    }
    ses.done = true; ses.finished = Date.now(); clearInterval(timerId); save(); go('#/result');
  }

  // 解説の「肢N」はデータ上の番号。画面の並べ替え（ord）に合わせて番号を付け直す
  const remap = (t, ord) => !ord ? t : String(t).replace(/肢([1-4１-４])/g, (m, d) => '肢' + (ord.indexOf('１２３４'.includes(d) ? '１２３４'.indexOf(d) : +d - 1) + 1));
  // 要点を先に、「詳しく」で本文・肢ごとの解説・覚え方・根拠
  function kaisetsuHtml(q, ord, fold) {
    if (q.jr) return jrHtml(JRMAP[q.jr], true);
    const k = q.kaisetsu || {};
    const r = t => nl(remap(t, ord));
    const exps = `<ol class="exps">` + ord.map((ci, j) => { const c = q.choices[ci]; return `<li class="${c.ans ? 'a' : ''}"><span class="no">${j + 1}</span><span>${esc(remap(c.exp, ord))}</span></li>`; }).join('') + `</ol>`;
    const more = `${k.body ? `<div class="bd">${r(k.body)}</div>` : ''}<h4>肢ごとの解説</h4>${exps}${k.memo ? `<div class="memo"><b>覚え方・注意</b>　${r(k.memo)}</div>` : ''}${basisHtml(q)}`;
    return `<section class="kai">${k.point ? `<div class="pt"><b>要点</b>${r(k.point)}</div>` : ''}` +
      (fold ? `<details class="more" ${viewQuiz.openMore ? 'open' : ''}><summary>詳しく（解説・肢ごと・根拠）</summary>${more}</details>` : more) + `</section>`;
  }
  function photoHtml(j) {
    const p = j && j.photo; if (!p) return '';
    const lic = p.license_url ? `<a href="${esc(p.license_url)}" target="_blank" rel="noopener">${esc(p.license)}</a>` : esc(p.license);
    return `<figure class="ph"><img src="img/jitsurei/${esc(p.img)}" alt="${esc(j.name)}" loading="lazy"><figcaption>写真：${esc(p.author || '作者不明')}／${lic}（縮小して掲載）／<a href="${esc(p.page)}" target="_blank" rel="noopener">Wikimedia Commons</a></figcaption></figure>`;
  }
  function jrHtml(j, asKai) {
    if (!j) return '';
    const k = j.kaisetsu || {};
    const facts = [['設計・計画', j.designer], ['年代', [j.year, j.era].filter(Boolean).join('・')], ['国', j.country], ['所在地', j.location]].filter(x => x[1]);
    return `<section class="kai">${asKai ? `<h3>解説：${esc(j.name)}</h3>` : ''}${photoHtml(j)}
      <dl class="facts">${facts.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
      ${k.point ? `<div class="pt"><b>試験で問われる点</b>${nl(k.point)}</div>` : ''}${k.body ? `<div class="bd">${nl(k.body)}</div>` : ''}
      ${k.miwake ? `<div class="memo"><b>見分け方</b>　${nl(k.miwake)}</div>` : ''}</section>`;
  }
  function basisHtml(q) {
    const b = (q.basis || []).map(x => x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>` : esc(x.label)).join('　');
    return `<div class="basis">根拠：${b || '—'}${q.note ? `<div style="margin-top:6px">${esc(q.note)}</div>` : ''}</div>`;
  }
  // ---------- 自信のボタン・自分のメモ ----------
  // 自信は今の画面で答えた回（justAns）だけ書き換える。画面を離れたら（次へ・前へ・画面移動）書き換えない。模試では出さない
  let justAns = null;
  const histAt = (id, t) => (S.hist[id] || []).find(x => x[0] === t);
  function confHtml(id) {
    const x = justAns && justAns.id === id && histAt(id, justAns.t); if (!x) return '';
    return `<div class="conf"><span class="cl">自信は</span><button class="cbtn ${x[3] === 1 ? 'on' : ''}" data-cf="1">自信あり</button><button class="cbtn ${x[3] === 0 ? 'on' : ''}" data-cf="0">あやふや</button>${x[1] && x[3] === 0 ? '<span class="small">明日の復習に出します</span>' : ''}</div>`;
  }
  function bindConf(id) {
    $app.querySelectorAll('[data-cf]').forEach(b => b.onclick = () => {
      const x = justAns && justAns.id === id && histAt(id, justAns.t); if (!x) return;
      const v = +b.dataset.cf;
      if (x[3] === v) x.length = 3; else x[3] = v;   // もう一度押すと「選ばなかった」に戻す
      save(); render.keepScroll = true; render();
    });
  }
  const noteHtml = id => `<div class="mynote"><label for="note">自分のメモ</label><textarea id="note" rows="2" maxlength="${NOTE_MAX}" placeholder="覚え方・間違えた理由など（${NOTE_MAX}字まで）">${esc(S.notes[id] || '')}</textarea><span class="small nn">${(S.notes[id] || '').length}/${NOTE_MAX}</span></div>`;
  function bindNote(id) {
    const ta = $app.querySelector('#note'); if (!ta) return;
    let tm = null;
    const put = () => { const v = ta.value.slice(0, NOTE_MAX); if (v.trim()) S.notes[id] = v; else delete S.notes[id]; const n = $app.querySelector('.mynote .nn'); if (n) n.textContent = `${v.length}/${NOTE_MAX}`; };
    const flush = () => { clearTimeout(tm); tm = null; put(); save(); };
    ta.oninput = () => { put(); clearTimeout(tm); tm = setTimeout(flush, 400); };
    ta.onchange = ta.onblur = flush;
  }
  // 「詳しく」を開いたら次の問題でも開いたままにする
  document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('.kai details.more')) viewQuiz.openMore = e.target.open; }, true);

  // ---------- 画面：結果 ----------
  const ring = p => `<svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.9" fill="none" stroke="#E5E7EB" stroke-width="3.2"/><circle cx="18" cy="18" r="15.9" fill="none" stroke="#1D4ED8" stroke-width="3.2" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="25" stroke-linecap="butt"/></svg>`;
  function updLine(d0) {
    const d1 = daysInfo(), L = [];
    if (d0 && d1.streak > (d0.best || 0) && d1.streak >= 2) L.push(`${d1.streak}日つづけて解きました（最長を更新）。`);
    if (d0 && d1.today > (d0.bestDay || 0) && d0.days > 0 && d1.today >= 10) L.push(`1 日に解いた数が自己最多（${d1.today}問）。`);
    if (d1.today >= (S.goal || 20) && (!d0 || d0.today < (S.goal || 20))) L.push(`今日の目標 ${S.goal || 20}問 を達成しました。`);
    return L.length ? `<p class="upd">${L.join('　')}</p>` : '';
  }
  function viewResult() {
    const ses = S.session;
    if (!ses || !ses.done) { go('#/'); return; }
    const by = {}, byT = {};
    let ok = 0, n = 0;
    const wrongIds = [];
    ses.qids.forEach(id => {
      const q = QMAP[id]; if (!q) return;
      const s = q.auto ? 'card' : q.jr ? 'jr' : q.subject;
      by[s] = by[s] || { ok: 0, n: 0 };
      const tk = (SUBJ[q.subject] && !q.auto && !q.jr ? SUBJ[q.subject] + '・' : '') + q.topic;
      byT[tk] = byT[tk] || { ok: 0, n: 0 };
      by[s].n++; byT[tk].n++; n++;
      const p = ses.picks[id];
      if (p !== undefined && q.choices[p].ans) { by[s].ok++; byT[tk].ok++; ok++; } else wrongIds.push(id);
    });
    const full = ses.mockKey === 'mall' || /^y\d{4}$/.test(ses.mockKey || '');
    let h = `<p class="crumb">${esc(ses.title)}</p><h1>結果</h1>`;
    if (wrongIds.length) h += `<button class="btn pri wide" id="retry">間違えた問題だけもう一度（${wrongIds.length}問）</button>`;
    h += `<div class="score">${ring(pct(ok, n))}<div><div class="big">${pct(ok, n)}<small>%</small></div><div class="muted"><span class="okn">${ok}/${n}</span> 問 正解${ses.mock ? `・時間 ${fmtTime(ses.elapsed)}` : ''}</div></div></div>`;
    h += updLine(ses.d0);
    let pass = true;
    if (ses.mock) {
      h += `<table><tr><th>科目</th><th>正答</th><th>問題数</th><th>基準点(${EXAM.passYear})</th></tr>`;
      Object.entries(by).forEach(([s, v]) => {
        const need = EXAM.pass[s];
        const good = need === undefined || v.ok >= need;
        if (!good) pass = false;
        h += `<tr><td>${esc(SUBJ[s] || (s === 'jr' ? '計画の実例' : '作品カード'))}</td><td class="${!good ? 'ng' : ''}">${v.ok}</td><td>${v.n}</td><td>${need ?? '—'}</td></tr>`;
      });
      h += `</table>`;
      if (full) h += `<div class="note">合否の目安：<b>${pass && ok >= EXAM.pass.total ? '合格ライン' : '不足'}</b>（総得点 ${ok}/${EXAM.pass.total} 以上、各科目の基準点）。基準点は ${EXAM.passYear} の値で、年ごとに補正されます。</div>`;
      else h += `<p class="small">基準点は ${EXAM.passYear} の科目別基準点（参考値）。</p>`;
    }
    h += `<h2>章ごと</h2><table class="byt"><tr><th>章</th><th>正答</th><th>問題数</th></tr>` + Object.entries(byT).map(([t, v]) => `<tr><td>${esc(t)}</td><td>${v.ok}</td><td>${v.n}</td></tr>`).join('') + `</table>`;
    h += `<h2>問題ごと</h2><div class="rows">`;
    ses.qids.forEach((id, k) => {
      const q = QMAP[id]; if (!q) return;
      const p = ses.picks[id];
      const good = p !== undefined && q.choices[p].ans;
      h += `<button class="row" data-k="${k}"><span class="num qno">${k + 1}</span><span class="name">${esc(q.stem.slice(0, 40))}…</span><span class="rk ${p === undefined ? '' : good ? 'ok' : 'ng'}">${p === undefined ? '未' : good ? '○' : '×'}</span></button>`;
    });
    h += `</div><div id="detail"></div><div class="btns"><button class="btn" id="home">ホームへ</button></div>`;
    $app.innerHTML = h;
    $app.querySelectorAll('.row[data-k]').forEach(b => b.onclick = () => showDetail(+b.dataset.k));
    $app.querySelector('#home').onclick = () => { S.session = null; save(); go('#/'); };
    const rt = $app.querySelector('#retry'); if (rt) rt.onclick = () => startSession({ title: '間違えた問題（' + ses.title.replace(/^間違えた問題（(.*)）$/, '$1') + '）', qids: wrongIds });
    function showDetail(k) {
      const id = ses.qids[k], q = QMAP[id], p = ses.picks[id], ord = ses.order[id];
      let d = `<h2>${k + 1}. ${esc(SUBJ[q.subject])}・${esc(q.topic)}</h2><p class="stem">${nl(q.stem)}</p>`;
      if (q.fig) d += `<div class="fig"><img src="fig/${esc(q.fig)}" alt="図"></div>`;
      d += `<ol class="choices">` + ord.map((ci, j) => { const c = q.choices[ci]; return `<li><div class="choice ${c.ans ? 'ok' : p === ci ? 'ng' : 'dim'}"><span class="no">${j + 1}</span><span class="ct">${esc(c.t)}</span></div></li>`; }).join('') + `</ol>` + kaisetsuHtml(q, ord, false) + noteHtml(id);
      const el = $app.querySelector('#detail'); el.innerHTML = d; bindNote(id); el.scrollIntoView();
    }
  }

  // ---------- 画面：記録 ----------
  function viewStats() {
    const di = daysInfo();
    let h = `<h1>記録</h1><div class="sum"><div><b>${di.week}</b><small>日</small><span>今週</span></div><div><b>${di.streak}</b><small>日</small><span>つづけて</span></div><div><b>${di.days}</b><small>日</small><span>学んだ日</span></div></div>`;
    {   // 解いた量の円：4択全体・科目ごと・一問一答（実例集由来は除く）
      const spA = split(QS.filter(isMain)), oq = OQ.filter(x => !x.jr), spO = split(oq);
      h += `<h2>解いた量<span class="h2s">直近の回答で分けた数</span></h2><div class="pieh" id="pieAll">${pie(spA, 120, '4択', 'pbig')}${pieLegend(spA)}</div>`;
      h += `<div class="pies" id="pieSubj">` + Object.keys(SUBJ).map(s => pie(split(subjQs(s)), 72, SUBJ[s], 'psm', s)).join('') + `</div>`;
      if (oq.length) h += `<div class="pieh" id="pieOq">${pie(spO, 120, '一問一答', 'pbig')}${pieLegend(spO)}</div><p class="small">一問一答の円に実例集の一問一答は含みません。</p>`;
    }
    h += `<table><tr><th>科目</th><th>解いた</th><th>直近正解</th><th>正答率</th></tr>`;
    Object.keys(SUBJ).forEach(s => { const st = subjStats(s); h += `<tr><td>${esc(SUBJ[s])}</td><td>${st.tried}/${st.total}</td><td>${st.lastOk}</td><td>${st.n ? st.rate + '%' : '—'}</td></tr>`; });
    h += `</table><h2>一問一答</h2><table><tr><th>科目</th><th>解いた</th><th>正答率</th></tr>`;
    Object.keys(OQ_SUBJ).forEach(s => { const L = OQ.filter(x => x.subject === s); if (!L.length) return; const st = stat(L); h += `<tr><td>${esc(OQ_SUBJ[s])}</td><td>${st.tried}/${L.length}</td><td>${st.n ? st.rate + '%' : '—'}</td></tr>`; });
    h += `</table>` + weakMapHtml();
    h += `<h2>苦手な分野（正答率の低い順、3回以上解いたもの）</h2>`;
    const tp = {};
    const add = (k, q) => { const t = tally(q); if (!t.n) return; tp[k] = tp[k] || { n: 0, c: 0 }; tp[k].n += t.n; tp[k].c += t.c; };
    QS.forEach(q => add((q.auto ? '作品カード' : q.jr ? '計画の実例' : SUBJ[q.subject]) + '・' + q.topic, q));
    OQ.forEach(q => add('一問一答・' + OQ_SUBJ[q.subject] + '・' + q.topic, q));
    const rows = Object.entries(tp).filter(([, v]) => v.n >= 3).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n).slice(0, 15);
    if (!rows.length) h += `<p class="empty">まだ記録がありません。問題を解くとここに出ます。</p>`;
    else h += `<table><tr><th>分野</th><th>回答</th><th>正答率</th></tr>` + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.n}</td><td>${pct(v.c, v.n)}%</td></tr>`).join('') + `</table>`;
    const dl = Object.entries(di.map).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 14);
    h += `<h2>日ごとの回答数（直近14日）</h2>` + (dl.length ? `<table>` + dl.map(([d, n]) => `<tr><td>${new Date(d + 'T12:00:00').toLocaleDateString('ja-JP')}</td><td>${n}問</td></tr>`).join('') + `</table>` : `<p class="empty">まだ記録がありません。</p>`);
    $app.innerHTML = h;
    $app.querySelectorAll('#wms button').forEach(b => b.onclick = () => { viewStats.ws = b.dataset.v; const y = window.scrollY; viewStats(); window.scrollTo(0, y); });
  }
  // 苦手マップ：章ごとの正答率（今の版の回答＋まとめた古い分＝tally と同じ数え方）。色が濃いほど正答率が低い。押すとその章の間違えた問題
  function weakMapHtml() {
    // 最初は回答のいちばん多い科目を出す
    const subj = SUBJ[viewStats.ws] ? viewStats.ws : Object.keys(SUBJ).map(s => [s, subjStats(s).n]).sort((a, b) => b[1] - a[1])[0][0];
    const q4 = subjQs(subj), qo = OQ.filter(x => x.subject === subj);
    const tags = chOrder(subj, [...new Set(q4.map(q => q.topic).concat(qo.map(x => x.topic)))]);
    const sum = L => L.reduce((a, q) => { const t = tally(q); a.n += t.n; a.c += t.c; if (isWrong(q)) a.w++; return a; }, { n: 0, c: 0, w: 0 });
    const cell = (v, k, href) => {
      if (!v.n) return `<td class="hc wm" data-k="${k}"></td>`;
      const r = pct(v.c, v.n), a = 0.1 + 0.8 * (100 - r) / 100;
      return `<td class="hc wm" data-k="${k}" data-n="${v.n}" data-c="${v.c}" style="background:rgba(29,78,216,${a.toFixed(2)});${a > 0.5 ? 'color:#fff' : ''}">${v.w ? `<a href="${href}" style="color:inherit">${r}%</a>` : `${r}%`}</td>`;
    };
    let h = `<h2>苦手マップ（章ごとの正答率）</h2><div class="seg" id="wms">` + Object.keys(SUBJ).map(s => `<button data-v="${s}" class="${s === subj ? 'on' : ''}">${esc(SUBJ[s])}</button>`).join('') + `</div>`;
    h += `<p class="small">色が濃いほど正答率が低い章です。数字を押すと、その章の間違えた問題を解けます。</p><div class="tw"><table class="trend wmap"><thead><tr><th>章</th><th>4択</th><th>一問一答</th><th>回答</th></tr></thead><tbody>`;
    tags.forEach(t => {
      const a = sum(q4.filter(q => q.topic === t)), b = sum(qo.filter(x => x.topic === t)), e = encodeURIComponent(t);
      h += `<tr data-t="${esc(t)}"><td class="tn">${esc(t)}</td>${cell(a, '4', `#/setup/${subj}/t/${e}/wrong`)}${cell(b, 'o', `#/oqset/${subj}/t/${e}/wrong`)}<td class="wn">${a.n + b.n || ''}</td></tr>`;
    });
    return h + `</tbody></table></div>`;
  }

  // ---------- 画面：一問一答 ----------
  function viewOqSet(subj, topic0, filt0) {
    const base = subj === 'all' ? OQ.slice() : OQ.filter(x => x.subject === subj);
    const st = { count: 20, filt: filt0 || 'all', topic: topic0 || '', src: 'all' };
    const topics = chOrder(subj, [...new Set(base.map(x => x.topic))]);
    const kinds = new Set(base.filter(x => !x.jr).map(x => x.msrc || ''));
    const FL = { all: 'すべて', wrong: '間違えた', new: '未回答' };
    const name = subj === 'all' ? '全科目' : OQ_SUBJ[subj] || '';
    const pool = () => base.filter(x => (!st.topic || x.topic === st.topic) && srcOk(x.msrc, st) && (st.filt === 'all' || (st.filt === 'wrong' && isWrong(x)) || (st.filt === 'new' && isNew(x))));
    const back = SUBJ[subj] ? '#/ch/' + subj : subj === 'all' ? '#/review' : '#/oqhome';
    const draw = () => {
      const p = pool();
      let h = `<p class="crumb"><a href="${back}">${SUBJ[subj] ? esc(SUBJ[subj]) : subj === 'all' ? '復習' : '一問一答'}</a></p><h1>一問一答：${esc(name)}${st.topic ? `<small>${esc(st.topic)}</small>` : ''}</h1>`;
      h += `<div class="lbl">出題数</div>` + segHtml('count', { 20: '20', 50: '50', 0: '全部' }, st.count);
      h += `<div class="lbl">対象</div>` + segHtml('filt', FL, st.filt);
      if (kinds.size > 1) h += `<div class="lbl">出典</div>` + segHtml('src', SRC, st.src);
      if (topics.length > 1) h += `<div class="lbl">分野</div><select id="topic"><option value="">すべての分野</option>` + topics.map(t => `<option ${st.topic === t ? 'selected' : ''}>${esc(t)}</option>`).join('') + `</select>`;
      h += `<p class="muted cnt">該当 ${p.length} 問</p><div class="btns"><button class="btn pri wide" id="start" ${p.length ? '' : 'disabled'}>始める</button></div>`;
      if (!p.length) h += `<p class="empty">${st.filt === 'wrong' ? '間違えた問題はありません。' : st.filt === 'new' ? 'すべて解きました。' : '問題がありません。'}</p>`;
      $app.innerHTML = h;
      $app.querySelectorAll('.seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () => { st[seg.dataset.k] = seg.dataset.k === 'count' ? +b.dataset.v : b.dataset.v; draw(); }));
      const ts = $app.querySelector('#topic'); if (ts) ts.onchange = () => { st.topic = ts.value; draw(); };
      $app.querySelector('#start').onclick = () => {
        S.oqs = { title: '一問一答：' + name + (st.topic ? '・' + st.topic : '') + (st.filt !== 'all' ? '・' + FL[st.filt] : ''), subj, ids: pickQuestions(p, st.count), idx: 0, picks: {}, d0: daysInfo() };
        save(); go('#/oq');
      };
    };
    draw();
  }
  function viewOq() {
    const ses = S.oqs;
    if (!ses || !ses.ids.length) { go('#/'); return; }
    if (ses.idx >= ses.ids.length) return viewOqEnd();
    const x = OQMAP[ses.ids[ses.idx]];
    if (!x) { ses.ids.splice(ses.idx, 1); save(); return render(); }
    const pick = ses.picks[x.id];
    const done = pick !== undefined;
    const n = ses.ids.length, i = ses.idx;
    let h = `<div class="qtop"><a class="quit" href="#/">中断</a><span class="qt">${esc(ses.title)}</span><span class="qn">${i + 1}/${n}</span></div><div class="progress"><i style="width:${pct(i + (done ? 1 : 0), n)}%"></i></div>`;
    h += `<div class="qmeta"><span class="tag">${esc(x.jr ? '実例集' : srcTag(x))}</span><span class="tp">${esc(OQ_SUBJ[x.subject])}・${esc(x.topic)}</span></div>`;
    if (x.head) h += `<div class="oqhead">${esc(x.head)}</div>`;
    h += `<p class="oqt">${esc(x.t)}</p>`;
    h += `<div class="tf"><button class="tfb ${done ? (x.ans ? 'ok' : pick === true ? 'ng' : 'dim') : ''}" data-v="1" ${done ? 'disabled' : ''}><span class="no">○</span>正しい</button><button class="tfb ${done ? (!x.ans ? 'ok' : pick === false ? 'ng' : 'dim') : ''}" data-v="0" ${done ? 'disabled' : ''}><span class="no">×</span>誤り</button></div>`;
    if (done) {
      const ok = pick === x.ans;
      h += `<div class="verdict ${ok ? 'ok' : 'ng'}"><span class="mk">${ok ? '○' : '×'}</span><span class="vt">${ok ? '正解' : '不正解'}</span><span class="va">（答え ${x.ans ? '○' : '×'}）</span></div>` + confHtml(x.id) + `<section class="kai"><div class="pt"><b>要点</b>${nl(x.exp)}</div></section>`;
      if (x.src && QMAP[x.src] && QMAP[x.src].kaisetsu) { const sq = QMAP[x.src]; h += `<details class="more"><summary>詳しく（元の4択問題と解説）</summary><p class="stem">${nl(sq.stem)}</p><ol class="choices">${sq.choices.map((c, ci) => `<li><div class="choice ${c.ans ? 'ok' : 'dim'}"><span class="no">${ci + 1}</span><span class="ct">${esc(c.t)}</span></div></li>`).join('')}</ol>${kaisetsuHtml(sq, [0, 1, 2, 3], false)}</details>`; }
      if (x.jr && JRMAP[x.jr]) h += `<details class="more" open><summary>${esc(JRMAP[x.jr].name)} の解説</summary>${jrHtml(JRMAP[x.jr], false)}</details>`;
      h += noteHtml(x.id);
    }
    h += `<div class="qnav"><button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>前へ</button><button class="btn pri" id="next" ${done ? '' : 'disabled'}>${i < n - 1 ? '次へ' : '結果を見る'}</button></div>`;
    $app.innerHTML = h;
    if (!render.keepScroll) window.scrollTo(0, 0);
    render.keepScroll = false;
    $app.querySelectorAll('.tfb').forEach(b => b.onclick = () => { const v = b.dataset.v === '1'; ses.picks[x.id] = v; justAns = { id: x.id, t: record(x, v === x.ans) }; save(); render.keepScroll = true; render(); });
    bindConf(x.id); bindNote(x.id);
    $app.querySelector('#prev').onclick = () => { ses.idx--; justAns = null; save(); render(); };
    $app.querySelector('#next').onclick = () => { ses.idx++; justAns = null; save(); render(); };
  }
  function viewOqEnd() {
    const ses = S.oqs;
    const ok = ses.ids.filter(id => OQMAP[id] && ses.picks[id] === OQMAP[id].ans).length;
    const wrong = ses.ids.filter(id => OQMAP[id] && ses.picks[id] !== OQMAP[id].ans);
    const n = ses.ids.length;
    let h = `<p class="crumb">${esc(ses.title)}</p><h1>結果</h1>`;
    if (wrong.length) h += `<button class="btn pri wide" id="retry">間違えた問題だけもう一度（${wrong.length}問）</button>`;
    h += `<div class="score">${ring(pct(ok, n))}<div><div class="big">${pct(ok, n)}<small>%</small></div><div class="muted"><span class="okn">${ok}/${n}</span> 問 正解</div></div></div>` + updLine(ses.d0) + `<h2>問題ごと</h2><div class="rows">`;
    ses.ids.forEach((id, k) => { const x = OQMAP[id]; if (!x) return; const g = ses.picks[id] === x.ans; h += `<div class="row"><span class="num qno">${k + 1}</span><span class="name">${esc(x.t.slice(0, 44))}…</span><span class="rk ${g ? 'ok' : 'ng'}">${g ? '○' : '×'}</span></div>`; });
    h += `</div><div class="btns"><button class="btn" id="home">ホームへ</button></div>`;
    $app.innerHTML = h; window.scrollTo(0, 0);
    $app.querySelector('#home').onclick = () => { S.oqs = null; save(); go('#/'); };
    const rt = $app.querySelector('#retry'); if (rt) rt.onclick = () => { S.oqs = { title: '間違えた問題（一問一答）', subj: ses.subj, ids: wrong, idx: 0, picks: {}, d0: daysInfo() }; save(); render(); };
  }

  // ---------- 画面：実例集 ----------
  function viewJr(id) {
    if (!JR.length) { $app.innerHTML = `<h1>実例集</h1><p class="empty">実例集のデータがありません。</p>`; return; }
    if (id && JRMAP[id]) {
      const j = JRMAP[id];
      const L = viewJr.list || JR.map(x => x.id); const k = L.indexOf(id);
      let h = `<p class="crumb"><a href="#/jr">実例集</a>　${esc(j.book)}・${esc(j.category || '')}</p><h1>${esc(j.name)}</h1>` + jrHtml(j, false);
      if (j.oq && j.oq.length) h += `<h2>確かめる（○×）</h2><ol class="choices">` + j.oq.map(x => `<li><details class="more"><summary>${esc(x.t)}</summary><div class="exp"><b class="rk ${x.ans ? 'ok' : 'ng'}">${x.ans ? '○' : '×'}</b>　${esc(x.exp)}</div></details></li>`).join('') + `</ol>`;
      h += `<div class="qnav static"><button class="btn" id="jp" ${k <= 0 ? 'disabled' : ''}>前へ</button><a class="btn" href="#/jr">一覧</a><button class="btn pri" id="jn" ${k < 0 || k >= L.length - 1 ? 'disabled' : ''}>次へ</button></div>`;
      $app.innerHTML = h; window.scrollTo(0, 0);
      const pv = $app.querySelector('#jp'); if (pv) pv.onclick = () => go('#/jr/' + L[k - 1]);
      const nx = $app.querySelector('#jn'); if (nx) nx.onclick = () => go('#/jr/' + L[k + 1]);
      return;
    }
    const st = viewJr.st = viewJr.st || { book: '', q: '' };
    const books = [...new Set(JR.map(j => j.book))];
    const L = JR.filter(j => (!st.book || j.book === st.book) && (!st.q || (j.name + j.designer + j.location + j.country).includes(st.q)));
    viewJr.list = L.map(j => j.id);
    let h = `<h1>計画の実例集</h1><div class="seg" id="bk"><button data-v="" class="${!st.book ? 'on' : ''}">すべて</button>` + books.map(b => `<button data-v="${esc(b)}" class="${st.book === b ? 'on' : ''}">${esc(b)}</button>`).join('') + `</div>`;
    h += `<div class="btns"><input type="search" id="q" placeholder="名称・設計者・所在地で探す" value="${esc(st.q)}" style="flex:1"><a class="btn pri" href="#/setup/jr">4択で解く</a></div><p class="small">${L.length} 件</p><div class="rows">`;
    h += L.map(j => `<a class="row jrow" href="#/jr/${j.id}">${j.photo ? `<img src="img/jitsurei/${esc(j.photo.img)}" alt="" loading="lazy">` : '<span class="noph"></span>'}<span class="name">${esc(j.name)}<br><span class="small">${esc([j.designer, j.year || j.era, j.country].filter(Boolean).join('・'))}</span></span></a>`).join('') + `</div>`;
    $app.innerHTML = h;
    $app.querySelectorAll('#bk button').forEach(b => b.onclick = () => { st.book = b.dataset.v; viewJr(); });
    const qi = $app.querySelector('#q'); qi.onchange = () => { st.q = qi.value.trim(); viewJr(); };
  }

  // ---------- 画面：作品カード ----------
  function viewCards() {
    const cards = D.cards || [];
    if (!cards.length) { $app.innerHTML = `<h1>作品カード</h1><p class="empty">カードのデータがありません。</p>`; return; }
    const books = [...new Set(cards.map(c => c.book))];
    const st = viewCards.st = viewCards.st || { book: '', q: '', idx: 0, open: false, onlyNew: false, order: null };
    const list = () => cards.filter(c => (!st.book || c.book === st.book) && (!st.onlyNew || !S.cardsKnown[c.id]) &&
      (!st.q || (c.name + c.designer + c.desc + c.location).includes(st.q)));
    const draw = () => {
      let L = list();
      if (st.order) L = st.order.map(id => L.find(c => c.id === id)).filter(Boolean).concat(L.filter(c => !st.order.includes(c.id)));
      if (st.idx >= L.length) st.idx = 0;
      const c = L[st.idx];
      let h = `<h1>作品カード</h1><div class="seg" data-k="book"><button data-v="" class="${!st.book ? 'on' : ''}">すべて</button>` +
        books.map(b => `<button data-v="${esc(b)}" class="${st.book === b ? 'on' : ''}">${esc(b)}</button>`).join('') + `</div>`;
      h += `<div class="btns"><input type="search" id="q" placeholder="名称・設計者で探す" value="${esc(st.q)}" style="flex:1">
        <button class="btn ${st.onlyNew ? 'pri' : ''}" id="onlyNew">未習得だけ</button><button class="btn" id="mix">混ぜる</button></div>`;
      if (!c) { h += `<p class="empty">該当するカードがありません。</p>`; }
      else {
        h += `<p class="small">${st.idx + 1}/${L.length}　覚えた ${L.filter(x => S.cardsKnown[x.id]).length}</p>`;
        h += `<div class="card" id="card"><div class="small">${esc(c.category || c.book)}</div><div class="nm">${esc(c.name)}</div>`;
        if (st.open) {
          h += `<dl>${c.designer ? `<dt>設計・計画</dt><dd>${esc(c.designer)}</dd>` : ''}${c.year || c.era ? `<dt>年代</dt><dd>${esc([c.year, c.era].filter(Boolean).join('・'))}</dd>` : ''}${c.country ? `<dt>国</dt><dd>${esc(c.country)}</dd>` : ''}${c.location ? `<dt>所在地</dt><dd>${esc(c.location)}</dd>` : ''}</dl><div>${esc(c.desc)}</div>`;
        } else h += `<p class="muted" style="margin-top:40px">タップで答えを表示</p>`;
        h += `</div><div class="qnav static"><button class="btn" id="cprev">前へ</button>
          <button class="btn ${S.cardsKnown[c.id] ? 'pri' : ''}" id="known">${S.cardsKnown[c.id] ? '覚えた（済）' : '覚えた'}</button>
          <button class="btn pri" id="cnext">次へ</button></div>`;
      }
      $app.innerHTML = h;
      $app.querySelectorAll('.seg button').forEach(b => b.onclick = () => { st.book = b.dataset.v; st.idx = 0; st.open = false; draw(); });
      const qi = $app.querySelector('#q'); qi.onchange = () => { st.q = qi.value.trim(); st.idx = 0; draw(); };
      $app.querySelector('#onlyNew').onclick = () => { st.onlyNew = !st.onlyNew; st.idx = 0; draw(); };
      $app.querySelector('#mix').onclick = () => { st.order = shuffle(list().map(x => x.id)); st.idx = 0; st.open = false; draw(); };
      if (!c) return;
      $app.querySelector('#card').onclick = () => { st.open = !st.open; draw(); };
      $app.querySelector('#cprev').onclick = () => { st.idx = (st.idx - 1 + L.length) % L.length; st.open = false; draw(); };
      $app.querySelector('#cnext').onclick = () => { st.idx = (st.idx + 1) % L.length; st.open = false; draw(); };
      $app.querySelector('#known').onclick = () => { if (S.cardsKnown[c.id]) delete S.cardsKnown[c.id]; else S.cardsKnown[c.id] = 1; save(); draw(); };
    };
    draw();
  }

  // ---------- 画面：数値カード（data_num.js は開いたときに読む） ----------
  let numP = null, numErr = false;
  const loadNum = () => numP = numP || (D.num ? Promise.resolve() : new Promise(res => {
    const el = document.createElement('script'); el.src = 'data_num.js'; el.async = true;
    el.onload = () => res(); el.onerror = () => { numErr = true; numP = null; res(); };
    document.head.appendChild(el);
  }));
  // 文の {…} が伏せた数値
  const numText = (x, open) => x.split(/\{([^}]*)\}/).map((s, i) => i % 2 ? (open ? `<b class="nans">${esc(s)}</b>` : `<span class="nblank" style="min-width:${Math.max(2, s.length * 0.62).toFixed(1)}em"></span>`) : esc(s)).join('');
  function viewNum() {
    const C = D.num || [];
    if (!C.length) { $app.innerHTML = `<p class="crumb"><a href="#/">ホーム</a></p><h1>数値カード</h1><p class="empty">${numErr ? 'カードのデータを読み込めませんでした。通信できる所で開き直してください。' : 'カードがありません。'}</p>`; return; }
    const st = viewNum.st = viewNum.st || { s: Object.keys(SUBJ)[0], t: '', only: false, idx: 0, open: false, order: null };
    const inS = C.filter(c => c.s === st.s);
    const topics = chOrder(st.s, [...new Set(inS.map(c => c.t))]);
    if (st.t && !topics.includes(st.t)) st.t = '';
    let L = inS.filter(c => (!st.t || c.t === st.t) && (!st.only || !S.numKnown[c.id]));
    if (st.order) { const m = Object.fromEntries(L.map(c => [c.id, c])); L = st.order.map(id => m[id]).filter(Boolean).concat(L.filter(c => !st.order.includes(c.id))); }
    if (st.idx >= L.length) st.idx = 0;
    const c = L[st.idx];
    const all = inS.filter(x => !st.t || x.t === st.t), nk = all.filter(x => S.numKnown[x.id]).length;
    let h = `<p class="crumb"><a href="#/">ホーム</a></p><h1>数値カード</h1><p class="muted">解説の中の数値を伏せた文です。カードを押すと答えが出ます。</p>`;
    h += `<div class="seg" id="ns">` + Object.keys(SUBJ).map(s => `<button data-v="${s}" class="${s === st.s ? 'on' : ''}">${esc(SUBJ[s])} ${C.filter(x => x.s === s).length}</button>`).join('') + `</div>`;
    h += `<select id="nt"><option value="">すべての章（${inS.length}枚）</option>` + topics.map(t => `<option value="${esc(t)}" ${st.t === t ? 'selected' : ''}>${esc(t)}（${inS.filter(x => x.t === t).length}枚）</option>`).join('') + `</select>`;
    h += `<div class="btns"><button class="btn ${st.only ? 'pri' : ''}" id="nonly">まだのものだけ</button><button class="btn" id="nmix">混ぜる</button></div>`;
    h += `<p class="small">覚えた <b id="nk">${nk}</b>/${all.length}枚${c ? `　<span id="npos">${st.idx + 1}/${L.length}</span>` : ''}</p>`;
    if (!c) h += `<p class="empty">${st.only ? 'この範囲のカードはすべて覚えました。' : 'カードがありません。'}</p>`;
    else {
      h += `<div class="card ncard" id="ncard" data-id="${c.id}"><div class="small">${esc(SUBJ[c.s])}・${esc(c.t)}${S.numKnown[c.id] ? '　<span class="nok">覚えた</span>' : ''}</div><p class="nx">${numText(c.x, st.open)}</p>${st.open ? '' : '<p class="small nhint">押すと答え</p>'}</div>`;
      h += `<div class="qnav static"><button class="btn" id="nprev">前へ</button><button class="btn" id="nnot">まだ</button><button class="btn pri" id="nknown">覚えた</button></div>`;
    }
    $app.innerHTML = h;
    const redraw = () => { viewNum(); };
    $app.querySelectorAll('#ns button').forEach(b => b.onclick = () => { st.s = b.dataset.v; st.t = ''; st.idx = 0; st.open = false; st.order = null; redraw(); });
    $app.querySelector('#nt').onchange = e => { st.t = e.target.value; st.idx = 0; st.open = false; redraw(); };
    $app.querySelector('#nonly').onclick = () => { st.only = !st.only; st.idx = 0; st.open = false; redraw(); };
    $app.querySelector('#nmix').onclick = () => { st.order = shuffle(inS.map(x => x.id)); st.idx = 0; st.open = false; redraw(); };
    if (!c) return;
    $app.querySelector('#ncard').onclick = () => { st.open = !st.open; redraw(); };
    $app.querySelector('#nprev').onclick = () => { st.idx = (st.idx - 1 + L.length) % L.length; st.open = false; redraw(); };
    // 覚えた／まだ を付けて次へ（「まだのものだけ」のときは覚えたカードが抜けるので位置はそのまま）
    const mark = k => { if (k) S.numKnown[c.id] = 1; else delete S.numKnown[c.id]; save(); if (!(st.only && k)) st.idx = (st.idx + 1) % L.length; st.open = false; redraw(); };
    $app.querySelector('#nknown').onclick = () => mark(true);
    $app.querySelector('#nnot').onclick = () => mark(false);
  }

  // ---------- 画面：聞いて覚える（一問一答の読み上げ、Web Speech API） ----------
  // 「問題 → 少し間 → ○か× → 理由」の順に読み、次々に流す。対応していない端末ではボタンを出さない
  const canSpeak = () => !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function';
  const LT = { ids: [], idx: 0, on: false, tok: 0, phase: 0, title: '' };
  const RATES = { 0.8: '0.8', 1: '1.0', 1.2: '1.2', 1.5: '1.5' };
  const reason = e => String(e || '').replace(/^(正しい|誤り)。?/, '').replace(/^正しくは、?/, '').trim();
  function speak(text) {
    return new Promise(res => {
      const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = S.ttsRate || 1;
      const v = speechSynthesis.getVoices().find(x => /^ja/i.test(x.lang)); if (v) u.voice = v;
      u.onend = u.onerror = () => res();
      speechSynthesis.speak(u);
    });
  }
  const pause = ms => new Promise(r => setTimeout(r, ms / (S.ttsRate || 1)));
  async function playFrom(i) {
    const tok = ++LT.tok; LT.on = true;
    try { speechSynthesis.cancel(); } catch (e) { }
    for (LT.idx = Math.max(0, i); LT.idx < LT.ids.length; LT.idx++) {
      const x = OQMAP[LT.ids[LT.idx]]; if (!x) continue;
      LT.phase = 0; drawListen();
      await speak((x.head ? x.head + '。' : '') + x.t); if (tok !== LT.tok) return;
      await pause(1500); if (tok !== LT.tok) return;
      LT.phase = 1; drawListen();
      await speak(x.ans ? '正しい。' : '誤り。'); if (tok !== LT.tok) return;
      const why = reason(x.exp); if (why) { await speak(why); if (tok !== LT.tok) return; }
      await pause(800); if (tok !== LT.tok) return;
    }
    LT.on = false; LT.idx = LT.ids.length - 1; drawListen();
  }
  function stopListen() { LT.tok++; LT.on = false; try { speechSynthesis.cancel(); } catch (e) { } }
  function drawListen() {
    if ((location.hash || '').slice(2).split('/')[0] !== 'listen') return;
    const box = $app.querySelector('#lnow'); if (!box) return;
    const x = OQMAP[LT.ids[LT.idx]];
    box.innerHTML = !x ? '' : `<p class="small">${LT.idx + 1}/${LT.ids.length}　${esc(OQ_SUBJ[x.subject])}・${esc(x.topic)}</p>${x.head ? `<div class="oqhead">${esc(x.head)}</div>` : ''}<p class="oqt">${esc(x.t)}</p>` +
      (LT.phase ? `<div class="verdict ${x.ans ? 'ok' : 'ng'}"><span class="mk">${x.ans ? '○' : '×'}</span><span class="vt">${x.ans ? '正しい' : '誤り'}</span></div>${reason(x.exp) ? `<section class="kai"><div class="pt">${nl(reason(x.exp))}</div></section>` : ''}` : '');
    const pb = $app.querySelector('#lplay'); if (pb) pb.textContent = LT.on ? '止める' : '再生';
  }
  function viewListen() {
    if (!canSpeak()) { $app.innerHTML = `<p class="crumb"><a href="#/">ホーム</a></p><h1>聞いて覚える</h1><p class="empty">この端末のブラウザは読み上げに対応していません。</p>`; return; }
    const st = viewListen.st = viewListen.st || { s: 'all', t: '', filt: 'all', count: 20 };
    const base = st.s === 'all' ? OQ.slice() : OQ.filter(x => x.subject === st.s);
    const topics = st.s === 'all' ? [] : chOrder(st.s, [...new Set(base.map(x => x.topic))]);
    const pool = base.filter(x => (!st.t || x.topic === st.t) && (st.filt === 'all' || isWrong(x)));
    let h = `<p class="crumb"><a href="#/">ホーム</a></p><h1>聞いて覚える</h1><p class="muted">一問一答を「問題 → 少し間 → ○か× → 理由」の順に読み上げます。通勤などで聞き流せます。</p>`;
    if (LT.ids.length) h += `<div id="lnow"></div><div class="btns lctl"><button class="btn" id="lprev">前へ</button><button class="btn pri" id="lplay">${LT.on ? '止める' : '再生'}</button><button class="btn" id="lnext">次へ</button></div>`;
    h += `<div class="lbl">読む速さ</div>` + segHtml('rate', RATES, S.ttsRate || 1);
    h += `<h2>読む問題</h2><div class="lbl">科目</div>` + segHtml('s', Object.assign({ all: '全科目' }, OQ_SUBJ), st.s);
    if (topics.length > 1) h += `<select id="lt"><option value="">すべての章</option>` + topics.map(t => `<option ${st.t === t ? 'selected' : ''}>${esc(t)}</option>`).join('') + `</select>`;
    h += `<div class="lbl">対象</div>` + segHtml('filt', { all: 'すべて', wrong: '間違えた' }, st.filt) + `<div class="lbl">数</div>` + segHtml('count', { 20: '20', 50: '50', 0: '全部' }, st.count);
    h += `<p class="muted cnt">該当 ${pool.length} 問</p><div class="btns"><button class="btn ${LT.ids.length ? '' : 'pri '}wide" id="lstart" ${pool.length ? '' : 'disabled'}>この条件で読み始める</button></div>`;
    h += `<p class="small">声と速さは端末によって違います。iPhone などでは画面を消すと読み上げが止まるので、画面をつけたまま使ってください。</p>`;
    $app.innerHTML = h;
    drawListen();
    $app.querySelectorAll('.seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () => {
      const k = seg.dataset.k, v = b.dataset.v;
      if (k === 'rate') { S.ttsRate = +v; save(); }
      else { st[k] = k === 'count' ? +v : v; if (k === 's') st.t = ''; }
      viewListen();
    }));
    const ts = $app.querySelector('#lt'); if (ts) ts.onchange = () => { st.t = ts.value; viewListen(); };
    $app.querySelector('#lstart').onclick = () => { LT.ids = pickQuestions(pool, st.count); viewListen(); playFrom(0); };
    const pb = $app.querySelector('#lplay'); if (pb) pb.onclick = () => { if (LT.on) { stopListen(); drawListen(); } else playFrom(LT.idx); };
    const nx = $app.querySelector('#lnext'); if (nx) nx.onclick = () => { if (LT.idx < LT.ids.length - 1) { if (LT.on) playFrom(LT.idx + 1); else { LT.idx++; LT.phase = 0; drawListen(); } } };
    const pv = $app.querySelector('#lprev'); if (pv) pv.onclick = () => { if (LT.idx > 0) { if (LT.on) playFrom(LT.idx - 1); else { LT.idx--; LT.phase = 0; drawListen(); } } };
  }

  // ---------- 画面：設定（書き出し・読み込み） ----------
  function exportJSON(tag) {
    const data = { app: APP_ID, v: 1, exportedAt: new Date().toISOString(), state: { hist: S.hist, bm: S.bm, cardsKnown: S.cardsKnown, agg: S.agg, notes: S.notes, numKnown: S.numKnown } };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    const d = new Date(); const ymd = `${d.getFullYear() % 100}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    a.href = URL.createObjectURL(blob); a.download = `一級学科_記録_${ymd}${tag || ''}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    S.lastExport = Date.now(); save();
  }
  function validImport(o) {
    if (!o || o.app !== APP_ID || !o.state || typeof o.state.hist !== 'object' || !o.state.hist) return false;
    const obj = v => v === undefined || (typeof v === 'object' && v && !Array.isArray(v));
    if (!obj(o.state.agg) || !obj(o.state.notes) || !obj(o.state.numKnown)) return false;
    if (Object.values(o.state.notes || {}).some(t => typeof t !== 'string')) return false;
    // 4 つ目（自信）は 0・1 か無し
    return Object.values(o.state.hist).every(a => Array.isArray(a) && a.every(x => Array.isArray(x) && typeof x[0] === 'number' && typeof x[1] === 'boolean' && (x[3] === undefined || x[3] === 0 || x[3] === 1)));
  }
  const cutNotes = n => Object.fromEntries(Object.entries(n || {}).map(([k, t]) => [k, String(t).slice(0, NOTE_MAX)]).filter(([, t]) => t.trim()));
  function viewSettings() {
    const n = Object.values(S.hist).reduce((a, x) => a + x.length, 0) + Object.values(S.agg).reduce((a, g) => a + Object.values(g).reduce((b, v) => b + v[0], 0), 0);
    let h = `<h1>設定</h1><div class="lbl">文字の大きさ</div><div class="seg" id="font">` +
      Object.keys(FONTS).map(k => `<button class="${S.font === k ? 'on' : ''}" data-v="${k}">${k}</button>`).join('') + `</div>`;
    h += `<div class="lbl">1 日の目標（4択と一問一答の合計）</div><div class="seg" id="goal">` + GOALS.map(g => `<button class="${(S.goal || 20) === g ? 'on' : ''}" data-v="${g}">${g}問</button>`).join('') + `</div>`;
    h += `<div class="lbl">1 日の復習の上限（復習の一覧に出す数）</div><div class="seg" id="revmax">` + [10, 30, 50, 100].map(g => `<button class="${revMax() === g ? 'on' : ''}" data-v="${g}">${g}問</button>`).join('') + `</div>`;
    h += `<h2>記録の控え</h2><p class="muted">記録はこの端末のブラウザに保存されます（回答 ${n} 件）。機種変更や PC・スマホ間の移し替え、ブラウザのデータ削除に備えて書き出してください。最後の書き出し：${S.lastExport ? new Date(S.lastExport).toLocaleString('ja-JP') : 'なし'}</p>
      <div class="btns"><button class="btn pri" id="exp">書き出す</button>
      <label class="btn">読み込む（合わせる）<input type="file" id="impM" accept=".json,application/json" hidden></label>
      <label class="btn">読み込む（置き換える）<input type="file" id="impR" accept=".json,application/json" hidden></label></div>
      <h2>記録の消去</h2><div class="btns"><button class="btn danger" id="clear">すべての記録を消す</button></div>
      <h2>このアプリについて</h2><p class="small">社内・関係者だけで使う学習用の資料です（市販の問題集・模試の論点を参考に作成）。法令の基準日 ${esc(D.lawDate || '')}。合否の目安は ${EXAM.passYear} の基準点による参考値です。誤りに気付いたら問題番号を控えておいてください。1 問の回答は直近 ${KEEP} 回分を残し、それより古い分は回数と正解数にまとめて保存します。</p>
      <h2>利用規約</h2><div class="small" id="kiyaku"><p>最終更新：2027 年 1 月 2 日</p>
      <p>1. 利用できる人：このアプリは、1 級建築士 学科試験の学習のため、作成者と作成者が認めた人（社内・関係者）だけが使うものです。URL・画面・問題を社外の人へ共有したり、SNS などに載せたりしないでください。</p>
      <p>2. 問題と解説：市販の問題集・資格学校の模試の論点を参考に作成した、学習用の内部資料です。法令は 2027 年 1 月 1 日時点の内容にもとづきます。合否の目安は過去の基準点による参考値です。</p>
      <p>3. 禁止事項：問題・解説・図の全部または一部の転載・複製・配布・販売。関係者以外に使わせること。</p>
      <p>4. 免責：内容に誤りがないことは保証しません。法令は原文（e-Gov 法令検索）で確かめてください。利用により生じた損害について作成者は責任を負いません。予告なく内容の変更や公開の停止をすることがあります。</p>
      <p>5. 記録：回答の記録は使っている端末のブラウザ内にだけ保存し、外部へは送りません。ブラウザのサイトデータを消すと記録も消えます。</p>
      <p>6. 問い合わせ：誤りに気付いたら、問題番号を添えて作成者に伝えてください。</p></div>
      <p class="small" id="a2hs">ホーム画面に追加すると、アプリのように開けてオフラインでも使え、記録も消えにくくなります（iPhone：Safari の共有 → ホーム画面に追加／Android：Chrome のメニュー（︙）→ アプリをインストール または ホーム画面に追加）。</p>`;
    $app.innerHTML = h;
    $app.querySelectorAll('#font button').forEach(b => b.onclick = () => { S.font = b.dataset.v; save(); applyFont(); viewSettings(); });
    $app.querySelectorAll('#goal button').forEach(b => b.onclick = () => { S.goal = +b.dataset.v; save(); viewSettings(); });
    $app.querySelectorAll('#revmax button').forEach(b => b.onclick = () => { S.revMax = +b.dataset.v; save(); viewSettings(); });
    $app.querySelector('#exp').onclick = () => exportJSON('');
    const imp = (input, replace) => input.onchange = () => {
      const f = input.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        let o; try { o = JSON.parse(r.result); } catch (e) { alert('読み込めません：JSON の形式ではありません'); return; }
        if (!validImport(o)) { alert('読み込めません：このアプリの記録ファイルではないか、壊れています'); return; }
        if (replace) {
          if (!confirm('今の記録を消して、ファイルの記録に置き換えます。直前の記録は自動で書き出します。よいですか？')) return;
          exportJSON('_置換前');
          S.hist = o.state.hist; S.bm = o.state.bm || {}; S.cardsKnown = o.state.cardsKnown || {}; S.agg = o.state.agg || {};
          S.notes = cutNotes(o.state.notes); S.numKnown = o.state.numKnown || {};
        } else {
          Object.entries(o.state.hist).forEach(([id, arr]) => {
            const cur = S.hist[id] || []; const at = new Map(cur.map(x => [x[0], x]));
            // 同じ回（時刻が一致）はそのまま。こちらに自信が無く、ファイルにあれば足す
            arr.forEach(x => { const c = at.get(x[0]); if (c && c[3] === undefined && x[3] !== undefined) c[3] = x[3]; });
            S.hist[id] = cur.concat(arr.filter(x => !at.has(x[0])).map(x => x.slice())).sort((a, b) => a[0] - b[0]);
          });
          // まとめた古い分は、同じ問題・版なら回数の多い方を使う（同じ記録を二度読んでも増えないように）
          Object.entries(o.state.agg || {}).forEach(([id, g]) => { const cur = S.agg[id] = S.agg[id] || {}; Object.entries(g).forEach(([v, x]) => { if (!cur[v] || cur[v][0] < x[0]) cur[v] = x.slice(); }); });
          Object.assign(S.bm, o.state.bm || {}); Object.assign(S.cardsKnown, o.state.cardsKnown || {}); Object.assign(S.numKnown, o.state.numKnown || {});
          // 同じ問題のメモが両方にあれば長い方を残す
          Object.entries(cutNotes(o.state.notes)).forEach(([id, t]) => { if (!S.notes[id] || S.notes[id].length < t.length) S.notes[id] = t; });
        }
        compactAll(); save(); alert('読み込みました'); viewSettings();
      };
      r.readAsText(f);
    };
    imp($app.querySelector('#impM'), false); imp($app.querySelector('#impR'), true);
    $app.querySelector('#clear').onclick = () => {
      if (!confirm('すべての記録（回答・ブックマーク・覚えたカード・メモ）を消します。直前の記録は自動で書き出します。よいですか？')) return;
      exportJSON('_消去前');
      const f = S.font, g = S.goal, rm = S.revMax, tr = S.ttsRate; S = blank(); S.font = f; S.goal = g; S.revMax = rm; S.ttsRate = tr; save(); viewSettings();
    };
  }

  // ---------- ルーター ----------
  const TAB_OF = { '': 'home', subjects: 'subj', ch: 'subj', setup: 'subj', oqset: 'subj', oqhome: 'subj', trend: 'home', year: 'home', mock: 'home', num: 'home', listen: 'home', review: 'review', notes: 'review', stats: 'stats' };
  // 実例集のデータが要る画面（実例集・実例の4択と一問一答・実例を含む途中の回・記録の一覧）
  function needJr(p) {
    if (['jr', 'stats', 'subjects', 'oqhome', 'review', 'notes', 'listen'].includes(p[0])) return true;
    if ((p[0] === 'setup' || p[0] === 'oqset') && (p[1] === 'jr' || (p[0] === 'oqset' && p[1] === 'all'))) return true;
    if ((p[0] === 'quiz' || p[0] === 'result') && S.session && S.session.qids.some(id => id.startsWith('jr-'))) return true;
    if (p[0] === 'oq' && S.oqs && S.oqs.ids.some(id => id.startsWith('oq:jr-'))) return true;
    return false;
  }
  function render() {
    clearInterval(timerId);
    const p = (location.hash || '#/').slice(2).split('/');
    if (p[0] !== 'listen' && LT.on) stopListen();   // 読み上げの画面を離れたら止める
    const inQuiz = p[0] === 'quiz' || p[0] === 'oq';
    document.body.classList.toggle('inq', inQuiz);
    document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (TAB_OF[p[0]] || '')));
    if (loadErr.length) { $app.innerHTML = `<h1>問題データを読めませんでした</h1><p class="muted">${loadErr.map(x => esc(SUBJ[x] || x)).join('・')} のデータを読み込めませんでした。通信できる所で開き直してください（記録は残っています）。</p>`; return; }
    if ((!isReady && p[0] !== '') || (!jrOk && needJr(p))) { $app.innerHTML = `<p class="empty">読み込み中…</p>`; return; }
    switch (p[0]) {
      case '': return viewHome();
      case 'subjects': return viewSubjects();
      case 'ch': return viewChapters(p[1]);
      case 'setup': return p[2] === 't' ? viewSetup(p[1], p[4] || 'all', decodeURIComponent(p[3] || '')) : viewSetup(p[1] || 'all', p[2]);
      case 'quiz': return viewQuiz();
      case 'result': return viewResult();
      case 'stats': return viewStats();
      case 'cards': return viewCards();
      case 'oqhome': return viewOqHome();
      case 'oqset': return viewOqSet(p[1] || 'keikaku', p[2] === 't' ? decodeURIComponent(p[3] || '') : '', p[2] === 't' ? p[4] || '' : p[2] || '');
      case 'oq': return viewOq();
      case 'jr': return viewJr(p[1]);
      case 'trend': return viewTrend(p[1]);
      case 'year': return viewYear();
      case 'mock': return viewMockList();
      case 'review': return viewReview();
      case 'notes': return viewNotes();
      case 'listen': return viewListen();
      case 'num':
        if (!D.num) { $app.innerHTML = `<p class="empty">読み込み中…</p>`; loadNum().then(() => { if ((location.hash || '').startsWith('#/num')) render(); }); return; }
        return viewNum();
      case 'settings': return viewSettings();
      default: return viewHome();
    }
  }
  // 上の帯：作品カードは手元版（データがあるとき）だけ。実例集があれば帯に出す
  const nav = document.querySelector('.bar nav');
  const navCards = nav && nav.querySelector('a[href="#/cards"]');
  if (navCards && !(D.cards || []).length) navCards.remove();
  const navJr = nav && nav.querySelector('a[href="#/jr"]');
  jrReady.then(() => { if (navJr && !JR.length) navJr.remove(); });
  window.addEventListener('hashchange', () => { justAns = null; window.scrollTo(0, 0); render(); });
  render();
  const rerender = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };
  ready.then(rerender);
  jrReady.then(() => { if (needJr((location.hash || '#/').slice(2).split('/'))) rerender(); });

  // service worker は全データを読み終え、load の後に登録する（初回の読み込みと回線を取り合わないように）
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    jrReady.then(() => new Promise(r => document.readyState === 'complete' ? r() : window.addEventListener('load', r, { once: true })))
      .then(() => navigator.serviceWorker.register('sw.js')).catch(() => {});
  }
})();
