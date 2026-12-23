/* 一級建築士 学科 問題アプリ（データは data.js の window.QDATA） */
(() => {
  'use strict';
  const D = window.QDATA || { subjects: {}, questions: [], cards: [] };
  const SUBJ = D.subjects;                       // { keikaku: '計画', ... }
  const QS = D.questions;
  const QMAP = Object.fromEntries(QS.map(q => [q.id, q]));
  const JR = D.jitsurei || [];
  const JRMAP = Object.fromEntries(JR.map(j => [j.id, j]));
  const isMain = q => !q.auto && !q.jr;   // 科目別・模試に使う問題
  // 一問一答：4択の肢（build.py が ○× を二重に確かめたもの）と実例集の○×
  const OQ_SUBJ = Object.assign({}, SUBJ, JR.length ? { jr: '計画の実例' } : {});
  const OQ = [];
  QS.forEach(q => { if (!isMain(q)) return; q.choices.forEach((c, ci) => { if (c.tf === true || c.tf === false) OQ.push({ id: `oq:${q.id}-${ci}`, ver: q.ver, subject: q.subject, topic: q.topic, head: q.head || '', t: c.t, ans: c.tf, exp: c.exp, src: q.id }); }); });
  JR.forEach(j => (j.oq || []).forEach((x, k) => OQ.push({ id: `oq:jr-${j.id}-${k}`, ver: 1, subject: 'jr', topic: j.category || j.book, head: '計画の実例（' + (j.category || j.book) + '）', t: x.t, ans: x.ans, exp: x.exp, jr: j.id })));
  const OQMAP = Object.fromEntries(OQ.map(x => [x.id, x]));
  const KEY = 'k1q.v1';
  const APP_ID = 'k1q';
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

  // ---------- 保存 ----------
  const blank = () => ({ v: 1, hist: {}, bm: {}, session: null, oqs: null, font: '中', lastExport: 0, cardsKnown: {} });
  let S;
  try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch (e) { S = blank(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { alert('記録を保存できませんでした（容量不足など）'); } };
  const applyFont = () => document.documentElement.style.setProperty('--fs', (FONTS[S.font] || 16) + 'px');
  applyFont();

  // ---------- 小物 ----------
  const $app = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const fmtTime = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(s).padStart(2, '0'); };
  const go = h => { location.hash = h; };

  // 今の版の回答だけを見る
  const attempts = q => (S.hist[q.id] || []).filter(a => a[2] === q.ver);
  const lastOk = q => { const a = attempts(q); return a.length ? a[a.length - 1][1] : null; };
  const isWrong = q => lastOk(q) === false;
  const isNew = q => attempts(q).length === 0;
  const record = (q, ok) => { (S.hist[q.id] = S.hist[q.id] || []).push([Date.now(), ok, q.ver]); };

  function subjStats(subj) {
    const list = QS.filter(q => q.subject === subj && isMain(q));
    let tried = 0, ok = 0, n = 0, c = 0;
    list.forEach(q => { const a = attempts(q); if (a.length) { tried++; if (a[a.length - 1][1]) ok++; } n += a.length; c += a.filter(x => x[1]).length; });
    return { total: list.length, tried, lastOk: ok, rate: pct(c, n), n };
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
    };
    save(); go('#/quiz');
  }

  function pickQuestions(pool, n) {
    // 新しい・間違えた問題を少し優先しつつ無作為に
    const w = shuffle(pool).sort((a, b) => score(b) - score(a) + (Math.random() - 0.5) * 1.5);
    return (n ? w.slice(0, n) : w).map(q => q.id);
    function score(q) { return isWrong(q) ? 1 : isNew(q) ? 0.6 : 0; }
  }

  function startMock(key) {
    const m = MOCKS.find(x => x.key === key);
    let qids = [], short = [];
    m.subj.forEach(s => {
      const pool = QS.filter(q => q.subject === s && isMain(q));
      const need = EXAM.count[s];
      if (pool.length < need) short.push(`${SUBJ[s]} ${pool.length}/${need}`);
      qids = qids.concat(shuffle(pool).slice(0, need).map(q => q.id));
    });
    if (short.length && !confirm('問題が足りない科目があります：' + short.join('、') + '\nあるだけで始めますか？')) return;
    startSession({ title: m.title, mock: true, mockKey: key, qids, min: m.min });
  }

  // ---------- 画面：ホーム ----------
  function viewHome() {
    const ses = S.session && !S.session.done ? S.session : null;
    const histN = Object.keys(S.hist).length;
    const needExport = histN > 0 && Date.now() - (S.lastExport || 0) > 14 * 864e5;
    const all = QS.filter(isMain);
    let h = '';
    if (ses) {
      const answered = Object.keys(ses.picks).length;
      h += `<div class="note">途中の「${esc(ses.title)}」があります（${answered}/${ses.qids.length} 問）。
        <div class="btns"><button class="btn pri" data-act="resume">続きから</button><button class="btn ghost" data-act="discard">やめる</button></div></div>`;
    }
    if (needExport) h += `<div class="note">記録の控えを ${S.lastExport ? '14 日以上' : 'まだ'} 書き出していません。<a href="#/settings">設定</a>から書き出せます。</div>`;
    h += `<h1>科目別に解く</h1><div class="rows">`;
    Object.keys(SUBJ).forEach(s => {
      const st = subjStats(s);
      h += `<button class="row" data-go="#/setup/${s}"><span class="name">${esc(SUBJ[s])}</span>
        <span class="num">${st.tried}/${st.total}問 ${st.n ? st.rate + '%' : '—'}</span>
        <span class="meter"><i style="width:${st.rate}%"></i></span></button>`;
    });
    const nCard = QS.filter(q => q.auto).length;
    if (nCard) h += `<button class="row" data-go="#/setup/card"><span class="name">作品カード問題（計画）</span><span class="num">${nCard}問</span></button>`;
    const nJr = QS.filter(q => q.jr).length;
    if (nJr) h += `<button class="row" data-go="#/setup/jr"><span class="name">計画の実例集（建物を当てる）</span><span class="num">${nJr}問</span></button><button class="row" data-go="#/jr"><span class="name">実例集を写真と解説で見る</span><span class="num">${JR.length}件</span></button>`;
    h += `</div>`;
    h += `<h2>一問一答（○×）</h2><div class="rows">`;
    Object.keys(OQ_SUBJ).forEach(s => {
      const L = OQ.filter(x => x.subject === s); if (!L.length) return;
      const t = L.filter(x => attempts(x).length).length;
      h += `<button class="row" data-go="#/oqset/${s}"><span class="name">${esc(OQ_SUBJ[s])}</span><span class="num">${t}/${L.length}問</span></button>`;
    });
    h += `</div>`;
    h += `<h2>模試</h2><div class="rows">`;
    MOCKS.forEach(m => {
      const n = m.subj.reduce((a, s) => a + EXAM.count[s], 0);
      h += `<button class="row" data-mock="${m.key}"><span class="name">${esc(m.title)}</span><span class="num">${n}問・${fmtTime(m.min * 60)}</span></button>`;
    });
    h += `</div>`;
    const nW = all.filter(isWrong).length, nN = all.filter(isNew).length, nB = all.filter(q => S.bm[q.id]).length;
    h += `<h2>復習</h2><div class="rows">
      <button class="row" data-go="#/setup/all/wrong"><span class="name">間違えた問題</span><span class="num">${nW}問</span></button>
      <button class="row" data-go="#/setup/all/new"><span class="name">まだ解いていない問題</span><span class="num">${nN}問</span></button>
      <button class="row" data-go="#/setup/all/bm"><span class="name">ブックマーク</span><span class="num">${nB}問</span></button></div>`;
    h += `<p class="small" style="margin-top:24px">4択 ${all.length} 問・一問一答 ${OQ.length} 問${JR.length ? `・実例 ${JR.length} 件` : ''}（オリジナル問題）。法令は ${esc(D.lawDate || '')} 施行のものを基準にしています。</p>`;
    $app.innerHTML = h;
    $app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
    $app.querySelectorAll('[data-mock]').forEach(b => b.onclick = () => startMock(b.dataset.mock));
    const r = $app.querySelector('[data-act=resume]'); if (r) r.onclick = () => go('#/quiz');
    const d = $app.querySelector('[data-act=discard]'); if (d) d.onclick = () => { if (confirm('途中の回答を破棄しますか？（解答済みの記録は残ります）')) { S.session = null; save(); render(); } };
  }

  // ---------- 画面：出題設定 ----------
  function viewSetup(subj, filt) {
    const isCard = subj === 'card';
    const base = isCard ? QS.filter(q => q.auto) : subj === 'jr' ? QS.filter(q => q.jr) : subj === 'all' ? QS.filter(isMain) : QS.filter(q => q.subject === subj && isMain(q));
    const st = { count: 10, filt: filt || 'all', topic: '' };
    const topics = [...new Set(base.map(q => q.topic))];
    const title = isCard ? '作品カード問題' : subj === 'jr' ? '計画の実例集' : subj === 'all' ? '全科目' : SUBJ[subj];
    const FL = { all: 'すべて', wrong: '間違えた', new: '未回答', bm: 'ブックマーク' };
    const pool = () => base.filter(q => (!st.topic || q.topic === st.topic) &&
      (st.filt === 'all' || (st.filt === 'wrong' && isWrong(q)) || (st.filt === 'new' && isNew(q)) || (st.filt === 'bm' && S.bm[q.id])));
    const draw = () => {
      const p = pool();
      let h = `<h1>${esc(title)}</h1>`;
      h += `<div class="muted">出題数</div><div class="seg" data-k="count">` + [10, 20, 0].map(n => `<button data-v="${n}" class="${st.count === n ? 'on' : ''}">${n || '全部'}</button>`).join('') + `</div>`;
      h += `<div class="muted">対象</div><div class="seg" data-k="filt">` + Object.entries(FL).map(([k, v]) => `<button data-v="${k}" class="${st.filt === k ? 'on' : ''}">${v}</button>`).join('') + `</div>`;
      if (topics.length > 1) {
        h += `<div class="muted">分野</div><select id="topic"><option value="">すべての分野</option>` +
          topics.map(t => `<option ${st.topic === t ? 'selected' : ''}>${esc(t)}</option>`).join('') + `</select>`;
      }
      h += `<p class="muted">該当 ${p.length} 問</p>`;
      h += `<div class="btns"><button class="btn pri" id="start" ${p.length ? '' : 'disabled'}>始める</button><a class="btn ghost" href="#/">戻る</a></div>`;
      if (!p.length) h += `<p class="empty">${st.filt === 'wrong' ? '間違えた問題はありません。' : st.filt === 'bm' ? 'ブックマークした問題はありません。' : st.filt === 'new' ? 'すべて解きました。' : '問題がありません。'}</p>`;
      $app.innerHTML = h;
      $app.querySelectorAll('.seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () => {
        st[seg.dataset.k] = seg.dataset.k === 'count' ? +b.dataset.v : b.dataset.v; draw();
      }));
      const ts = $app.querySelector('#topic'); if (ts) ts.onchange = () => { st.topic = ts.value; draw(); };
      $app.querySelector('#start').onclick = () => startSession({ title: title + (st.filt !== 'all' ? '・' + FL[st.filt] : ''), qids: pickQuestions(p, st.count) });
    };
    draw();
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
    let h = `<div class="qhead"><span>${esc(ses.title)}　${i + 1}/${n}</span>${ses.mock ? `<span class="timer" id="timer"></span>` : ''}</div>`;
    h += `<div class="progress"><i style="width:${pct(ses.mock ? Object.keys(ses.picks).length : i + (shown ? 1 : 0), n)}%"></i></div>`;
    h += `<div class="small">${esc(SUBJ[q.subject])}・${esc(q.topic)}${q.ref ? '　参考：' + esc(q.ref) : ''}
      <button class="mark ${S.bm[q.id] ? 'on' : ''}" id="bm" style="float:right">${S.bm[q.id] ? '★ ブックマーク中' : '☆ ブックマーク'}</button></div>`;
    h += `<p class="stem">${nl(q.stem)}</p>`;
    if (q.fig) h += `<div class="fig"><img src="fig/${esc(q.fig)}" alt="図"></div>`;
    h += `<ol class="choices">`;
    ord.forEach((ci, k) => {
      const c = q.choices[ci];
      let cls = '';
      if (shown) cls = c.ans ? 'ok' : (pick === ci ? 'ng' : '');
      else if (pick === ci) cls = 'sel';
      h += `<li><button class="choice ${cls}" data-ci="${ci}" ${shown ? 'disabled' : ''}><span class="no">${k + 1}</span><span>${esc(c.t)}</span></button>
        ${shown ? `<div class="exp">${esc(remap(c.exp, ord))}</div>` : ''}</li>`;
    });
    h += `</ol>`;
    if (shown) {
      const ok = q.choices[pick] && q.choices[pick].ans;
      h += `<div class="verdict ${ok ? 'ok' : 'ng'}">${ok ? '正解' : '不正解'}（正答 ${ord.findIndex(ci => q.choices[ci].ans) + 1}）</div>`;
      h += kaisetsuHtml(q, ord);
      h += q.jr ? '' : basisHtml(q);
    }
    h += `<div class="qnav">
      <button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>前へ</button>
      ${ses.mock ? `<button class="btn" id="list">一覧</button>` : ''}
      ${i < n - 1 ? `<button class="btn pri" id="next">次へ</button>` : `<button class="btn pri" id="finish">${ses.mock ? '採点する' : '結果を見る'}</button>`}
    </div>`;
    if (ses.mock && ses.showList) {
      h += `<h2>解答状況</h2><div class="seg">` + ses.qids.map((id, k) => `<button data-jump="${k}" class="${k === i ? 'on' : ''}" style="min-width:3em">${k + 1}${ses.picks[id] !== undefined ? '' : '・'}</button>`).join('') + `</div><p class="small">「・」は未解答</p>`;
    }
    $app.innerHTML = h;
    window.scrollTo(0, 0);

    $app.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      const ci = +b.dataset.ci;
      ses.picks[q.id] = ci;
      if (!ses.mock) { ses.revealed[q.id] = true; record(q, !!q.choices[ci].ans); }
      save(); render(); if (!ses.mock) setTimeout(() => { const v = $app.querySelector('.verdict'); v && v.scrollIntoView({ block: 'center' }); }, 0);
    });
    $app.querySelector('#bm').onclick = () => { if (S.bm[q.id]) delete S.bm[q.id]; else S.bm[q.id] = 1; save(); render(); };
    $app.querySelector('#prev').onclick = () => { ses.idx--; save(); render(); };
    const nx = $app.querySelector('#next'); if (nx) nx.onclick = () => { ses.idx++; save(); render(); };
    const ls = $app.querySelector('#list'); if (ls) ls.onclick = () => { ses.showList = !ses.showList; save(); render(); };
    $app.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => { ses.idx = +b.dataset.jump; save(); render(); });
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

  const nl = s => esc(s).replace(/\n/g, '<br>');
  // 解説の「肢N」はデータ上の番号。画面の並べ替え（ord）に合わせて番号を付け直す
  const remap = (t, ord) => !ord ? t : String(t).replace(/肢([1-4１-４])/g, (m, d) => '肢' + (ord.indexOf('１２３４'.includes(d) ? '１２３４'.indexOf(d) : +d - 1) + 1));
  function kaisetsuHtml(q, ord) {
    if (q.jr) return jrHtml(JRMAP[q.jr], true);
    const k = q.kaisetsu; if (!k) return '';
    const r = t => nl(remap(t, ord));
    return `<section class="kai"><h3>解説</h3><div class="pt"><b>要点</b><br>${r(k.point)}</div><div class="bd">${r(k.body)}</div>${k.memo ? `<div class="memo"><b>覚え方・注意</b>　${r(k.memo)}</div>` : ''}</section>`;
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
      ${k.point ? `<div class="pt"><b>試験で問われる点</b><br>${nl(k.point)}</div>` : ''}${k.body ? `<div class="bd">${nl(k.body)}</div>` : ''}
      ${k.miwake ? `<div class="memo"><b>見分け方</b>　${nl(k.miwake)}</div>` : ''}</section>`;
  }
  function basisHtml(q) {
    const b = (q.basis || []).map(x => x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>` : esc(x.label)).join('　');
    return `<div class="basis">根拠：${b || '—'}${q.note ? `<div style="margin-top:6px">${esc(q.note)}</div>` : ''}</div>`;
  }

  // ---------- 画面：結果 ----------
  function viewResult() {
    const ses = S.session;
    if (!ses || !ses.done) { go('#/'); return; }
    const by = {};
    let ok = 0, n = 0;
    ses.qids.forEach(id => {
      const q = QMAP[id]; if (!q) return;
      const s = q.auto ? 'card' : q.jr ? 'jr' : q.subject;
      by[s] = by[s] || { ok: 0, n: 0 };
      by[s].n++; n++;
      const p = ses.picks[id];
      if (p !== undefined && q.choices[p].ans) { by[s].ok++; ok++; }
    });
    let h = `<h1>${esc(ses.title)} の結果</h1><p><span class="big">${ok}/${n}</span>　正答率 ${pct(ok, n)}%${ses.mock ? `　時間 ${fmtTime(ses.elapsed)}` : ''}</p>`;
    const full = ses.mockKey === 'mall';
    h += `<table><tr><th>科目</th><th>正答</th><th>問題数</th>${ses.mock ? `<th>基準点(${EXAM.passYear})</th>` : ''}</tr>`;
    let pass = true;
    Object.entries(by).forEach(([s, v]) => {
      const need = EXAM.pass[s];
      const good = need === undefined || v.ok >= need;
      if (!good) pass = false;
      h += `<tr><td>${esc(SUBJ[s] || (s === 'jr' ? '計画の実例' : '作品カード'))}</td><td class="${ses.mock && !good ? 'ng' : ''}">${v.ok}</td><td>${v.n}</td>${ses.mock ? `<td>${need ?? '—'}</td>` : ''}</tr>`;
    });
    h += `</table>`;
    if (full) {
      const tOK = ok >= EXAM.pass.total;
      h += `<div class="note">合否の目安：<b>${pass && tOK ? '合格ライン' : '不足'}</b>（総得点 ${ok}/${EXAM.pass.total} 以上、各科目の基準点）。基準点は ${EXAM.passYear} の値で、年ごとに補正されます。</div>`;
    } else if (ses.mock) {
      h += `<p class="small">基準点は ${EXAM.passYear} の科目別基準点（参考値）。</p>`;
    }
    h += `<h2>問題ごと</h2><div class="rows">`;
    ses.qids.forEach((id, k) => {
      const q = QMAP[id]; if (!q) return;
      const p = ses.picks[id];
      const good = p !== undefined && q.choices[p].ans;
      h += `<button class="row" data-k="${k}"><span class="num" style="min-width:2.5em">${k + 1}</span><span class="name">${esc(q.stem.slice(0, 40))}…</span><span class="${good ? 'ok' : 'ng'}" style="color:var(--${good ? 'ok' : 'ng'})">${p === undefined ? '未' : good ? '○' : '×'}</span></button>`;
    });
    h += `</div><div id="detail"></div><div class="btns"><button class="btn pri" id="home">ホームへ</button>
      ${ses.qids.some(id => { const q = QMAP[id]; const p = ses.picks[id]; return q && (p === undefined || !q.choices[p].ans); }) ? '<button class="btn" id="retry">間違えた問題をもう一度</button>' : ''}</div>`;
    $app.innerHTML = h;
    $app.querySelectorAll('.row[data-k]').forEach(b => b.onclick = () => showDetail(+b.dataset.k));
    $app.querySelector('#home').onclick = () => { S.session = null; save(); go('#/'); };
    const rt = $app.querySelector('#retry'); if (rt) rt.onclick = () => {
      const ids = ses.qids.filter(id => { const q = QMAP[id]; const p = ses.picks[id]; return q && (p === undefined || !q.choices[p].ans); });
      startSession({ title: '間違えた問題（' + ses.title + '）', qids: ids });
    };
    function showDetail(k) {
      const id = ses.qids[k], q = QMAP[id], p = ses.picks[id], ord = ses.order[id];
      let d = `<h2>${k + 1}. ${esc(SUBJ[q.subject])}・${esc(q.topic)}</h2><p class="stem">${nl(q.stem)}</p>`;
      if (q.fig) d += `<div class="fig"><img src="fig/${esc(q.fig)}" alt="図"></div>`;
      d += `<ol class="choices">` + ord.map((ci, j) => { const c = q.choices[ci]; return `<li><div class="choice ${c.ans ? 'ok' : p === ci ? 'ng' : ''}"><span class="no">${j + 1}</span><span>${esc(c.t)}</span></div><div class="exp">${esc(remap(c.exp, ord))}</div></li>`; }).join('') + `</ol>` + kaisetsuHtml(q, ord) + (q.jr ? '' : basisHtml(q));
      const el = $app.querySelector('#detail'); el.innerHTML = d; el.scrollIntoView();
    }
  }

  // ---------- 画面：記録 ----------
  function viewStats() {
    let h = `<h1>記録</h1><table><tr><th>科目</th><th>解いた</th><th>直近正解</th><th>正答率</th></tr>`;
    Object.keys(SUBJ).forEach(s => { const st = subjStats(s); h += `<tr><td>${esc(SUBJ[s])}</td><td>${st.tried}/${st.total}</td><td>${st.lastOk}</td><td>${st.n ? st.rate + '%' : '—'}</td></tr>`; });
    h += `</table><h2>一問一答</h2><table><tr><th>科目</th><th>解いた</th><th>正答率</th></tr>`;
    Object.keys(OQ_SUBJ).forEach(s => { const L = OQ.filter(x => x.subject === s); if (!L.length) return; let t = 0, n = 0, c = 0; L.forEach(x => { const a = attempts(x); if (a.length) t++; n += a.length; c += a.filter(y => y[1]).length; }); h += `<tr><td>${esc(OQ_SUBJ[s])}</td><td>${t}/${L.length}</td><td>${n ? pct(c, n) + '%' : '—'}</td></tr>`; });
    h += `</table><h2>苦手な分野（正答率の低い順、3回以上解いたもの）</h2>`;
    const tp = {};
    QS.forEach(q => { const a = attempts(q); if (!a.length) return; const k = (q.auto ? '作品カード' : q.jr ? '計画の実例' : SUBJ[q.subject]) + '・' + q.topic; tp[k] = tp[k] || { n: 0, c: 0 }; tp[k].n += a.length; tp[k].c += a.filter(x => x[1]).length; });
    OQ.forEach(q => { const a = attempts(q); if (!a.length) return; const k = '一問一答・' + OQ_SUBJ[q.subject] + '・' + q.topic; tp[k] = tp[k] || { n: 0, c: 0 }; tp[k].n += a.length; tp[k].c += a.filter(x => x[1]).length; });
    const rows = Object.entries(tp).filter(([, v]) => v.n >= 3).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n).slice(0, 15);
    if (!rows.length) h += `<p class="empty">まだ記録がありません。問題を解くとここに出ます。</p>`;
    else h += `<table><tr><th>分野</th><th>回答</th><th>正答率</th></tr>` + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.n}</td><td>${pct(v.c, v.n)}%</td></tr>`).join('') + `</table>`;
    const days = {};
    Object.values(S.hist).forEach(a => a.forEach(x => { const d = new Date(x[0]).toLocaleDateString('ja-JP'); days[d] = (days[d] || 0) + 1; }));
    const dl = Object.entries(days).sort((a, b) => new Date(b[0]) - new Date(a[0])).slice(0, 14);
    h += `<h2>日ごとの回答数（直近14日）</h2>` + (dl.length ? `<table>` + dl.map(([d, n]) => `<tr><td>${d}</td><td>${n}問</td></tr>`).join('') + `</table>` : `<p class="empty">まだ記録がありません。</p>`);
    $app.innerHTML = h;
  }

  // ---------- 画面：一問一答 ----------
  function viewOqSet(subj) {
    const base = OQ.filter(x => x.subject === subj);
    const st = { count: 20, filt: 'all', topic: '' };
    const topics = [...new Set(base.map(x => x.topic))];
    const FL = { all: 'すべて', wrong: '間違えた', new: '未回答' };
    const pool = () => base.filter(x => (!st.topic || x.topic === st.topic) && (st.filt === 'all' || (st.filt === 'wrong' && isWrong(x)) || (st.filt === 'new' && isNew(x))));
    const draw = () => {
      const p = pool();
      let h = `<h1>一問一答：${esc(OQ_SUBJ[subj] || '')}</h1>`;
      h += `<div class="muted">出題数</div><div class="seg" data-k="count">` + [20, 50, 0].map(n => `<button data-v="${n}" class="${st.count === n ? 'on' : ''}">${n || '全部'}</button>`).join('') + `</div>`;
      h += `<div class="muted">対象</div><div class="seg" data-k="filt">` + Object.entries(FL).map(([k, v]) => `<button data-v="${k}" class="${st.filt === k ? 'on' : ''}">${v}</button>`).join('') + `</div>`;
      if (topics.length > 1) h += `<div class="muted">分野</div><select id="topic"><option value="">すべての分野</option>` + topics.map(t => `<option ${st.topic === t ? 'selected' : ''}>${esc(t)}</option>`).join('') + `</select>`;
      h += `<p class="muted">該当 ${p.length} 問</p><div class="btns"><button class="btn pri" id="start" ${p.length ? '' : 'disabled'}>始める</button><a class="btn ghost" href="#/">戻る</a></div>`;
      if (!p.length) h += `<p class="empty">${st.filt === 'wrong' ? '間違えた問題はありません。' : st.filt === 'new' ? 'すべて解きました。' : '問題がありません。'}</p>`;
      $app.innerHTML = h;
      $app.querySelectorAll('.seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () => { st[seg.dataset.k] = seg.dataset.k === 'count' ? +b.dataset.v : b.dataset.v; draw(); }));
      const ts = $app.querySelector('#topic'); if (ts) ts.onchange = () => { st.topic = ts.value; draw(); };
      $app.querySelector('#start').onclick = () => {
        S.oqs = { title: '一問一答：' + OQ_SUBJ[subj] + (st.filt !== 'all' ? '・' + FL[st.filt] : ''), subj, ids: pickQuestions(p, st.count), idx: 0, picks: {} };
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
    let h = `<div class="qhead"><span>${esc(ses.title)}　${i + 1}/${n}</span></div><div class="progress"><i style="width:${pct(i + (done ? 1 : 0), n)}%"></i></div>`;
    h += `<div class="small">${esc(OQ_SUBJ[x.subject])}・${esc(x.topic)}</div>`;
    if (x.head) h += `<div class="oqhead">${esc(x.head)}</div>`;
    h += `<p class="oqt">${esc(x.t)}</p>`;
    h += `<div class="tf"><button class="btn tfb ${done ? (x.ans ? 'ok' : pick === true ? 'ng' : '') : ''}" data-v="1" ${done ? 'disabled' : ''}>○ 正しい</button><button class="btn tfb ${done ? (!x.ans ? 'ok' : pick === false ? 'ng' : '') : ''}" data-v="0" ${done ? 'disabled' : ''}>× 誤り</button></div>`;
    if (done) {
      const ok = pick === x.ans;
      h += `<div class="verdict ${ok ? 'ok' : 'ng'}">${ok ? '正解' : '不正解'}（答え ${x.ans ? '○' : '×'}）</div><div class="kai"><div class="bd">${nl(x.exp)}</div></div>`;
      if (x.src && QMAP[x.src] && QMAP[x.src].kaisetsu) { const sq = QMAP[x.src]; h += `<details class="more"><summary>元の4択問題と解説を見る</summary><p class="stem">${nl(sq.stem)}</p><ol class="choices">${sq.choices.map((c, ci) => `<li><div class="choice ${c.ans ? 'ok' : ''}"><span class="no">${ci + 1}</span><span>${esc(c.t)}</span></div></li>`).join('')}</ol>${kaisetsuHtml(sq, [0, 1, 2, 3])}</details>`; }
      if (x.jr && JRMAP[x.jr]) h += `<details class="more" open><summary>${esc(JRMAP[x.jr].name)} の解説</summary>${jrHtml(JRMAP[x.jr], false)}</details>`;
    }
    h += `<div class="qnav"><button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>前へ</button><button class="btn pri" id="next" ${done ? '' : 'disabled'}>${i < n - 1 ? '次へ' : '結果を見る'}</button></div>`;
    $app.innerHTML = h; window.scrollTo(0, 0);
    $app.querySelectorAll('.tfb').forEach(b => b.onclick = () => { const v = b.dataset.v === '1'; ses.picks[x.id] = v; record(x, v === x.ans); save(); render(); });
    $app.querySelector('#prev').onclick = () => { ses.idx--; save(); render(); };
    $app.querySelector('#next').onclick = () => { ses.idx++; save(); render(); };
  }
  function viewOqEnd() {
    const ses = S.oqs;
    const ok = ses.ids.filter(id => OQMAP[id] && ses.picks[id] === OQMAP[id].ans).length;
    const wrong = ses.ids.filter(id => OQMAP[id] && ses.picks[id] !== OQMAP[id].ans);
    let h = `<h1>${esc(ses.title)} の結果</h1><p><span class="big">${ok}/${ses.ids.length}</span>　正答率 ${pct(ok, ses.ids.length)}%</p><div class="rows">`;
    ses.ids.forEach((id, k) => { const x = OQMAP[id]; if (!x) return; const g = ses.picks[id] === x.ans; h += `<div class="row"><span class="num" style="min-width:2.5em">${k + 1}</span><span class="name">${esc(x.t.slice(0, 44))}…</span><span style="color:var(--${g ? 'ok' : 'ng'})">${g ? '○' : '×'}</span></div>`; });
    h += `</div><div class="btns"><button class="btn pri" id="home">ホームへ</button>${wrong.length ? '<button class="btn" id="retry">間違えた問題をもう一度</button>' : ''}</div>`;
    $app.innerHTML = h;
    $app.querySelector('#home').onclick = () => { S.oqs = null; save(); go('#/'); };
    const rt = $app.querySelector('#retry'); if (rt) rt.onclick = () => { S.oqs = { title: '間違えた問題（一問一答）', subj: ses.subj, ids: wrong, idx: 0, picks: {} }; save(); render(); };
  }

  // ---------- 画面：実例集 ----------
  function viewJr(id) {
    if (!JR.length) { $app.innerHTML = `<h1>実例集</h1><p class="empty">実例集のデータがありません。</p>`; return; }
    if (id && JRMAP[id]) {
      const j = JRMAP[id];
      const L = viewJr.list || JR.map(x => x.id); const k = L.indexOf(id);
      let h = `<p class="small"><a href="#/jr">実例集</a>　${esc(j.book)}・${esc(j.category || '')}</p><h1>${esc(j.name)}</h1>` + jrHtml(j, false);
      if (j.oq && j.oq.length) h += `<h2>確かめる（○×）</h2><ol class="choices">` + j.oq.map(x => `<li><details class="more"><summary>${esc(x.t)}</summary><div class="exp" style="margin-left:0"><b style="color:var(--${x.ans ? 'ok' : 'ng'})">${x.ans ? '○' : '×'}</b>　${esc(x.exp)}</div></details></li>`).join('') + `</ol>`;
      h += `<div class="qnav"><button class="btn" id="jp" ${k <= 0 ? 'disabled' : ''}>前へ</button><a class="btn" href="#/jr">一覧</a><button class="btn pri" id="jn" ${k < 0 || k >= L.length - 1 ? 'disabled' : ''}>次へ</button></div>`;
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
        h += `</div><div class="qnav"><button class="btn" id="cprev">前へ</button>
          <button class="btn ${S.cardsKnown[c.id] ? 'pri' : ''}" id="known">${S.cardsKnown[c.id] ? '覚えた ✓' : '覚えた'}</button>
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

  // ---------- 画面：設定（書き出し・読み込み） ----------
  function exportJSON(tag) {
    const data = { app: APP_ID, v: 1, exportedAt: new Date().toISOString(), state: { hist: S.hist, bm: S.bm, cardsKnown: S.cardsKnown } };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    const d = new Date(); const ymd = `${d.getFullYear() % 100}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    a.href = URL.createObjectURL(blob); a.download = `一級学科_記録_${ymd}${tag || ''}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    S.lastExport = Date.now(); save();
  }
  function validImport(o) {
    if (!o || o.app !== APP_ID || !o.state || typeof o.state.hist !== 'object') return false;
    return Object.values(o.state.hist).every(a => Array.isArray(a) && a.every(x => Array.isArray(x) && typeof x[0] === 'number' && typeof x[1] === 'boolean'));
  }
  function viewSettings() {
    const n = Object.values(S.hist).reduce((a, x) => a + x.length, 0);
    let h = `<h1>設定</h1><div class="muted">文字の大きさ</div><div class="seg" id="font">` +
      Object.keys(FONTS).map(k => `<button class="${S.font === k ? 'on' : ''}" data-v="${k}">${k}</button>`).join('') + `</div>`;
    h += `<h2>記録の控え</h2><p class="muted">記録はこの端末のブラウザに保存されます（回答 ${n} 件）。機種変更や PC・スマホ間の移し替え、ブラウザのデータ削除に備えて書き出してください。最後の書き出し：${S.lastExport ? new Date(S.lastExport).toLocaleString('ja-JP') : 'なし'}</p>
      <div class="btns"><button class="btn pri" id="exp">書き出す</button>
      <label class="btn">読み込む（合わせる）<input type="file" id="impM" accept=".json,application/json" hidden></label>
      <label class="btn">読み込む（置き換える）<input type="file" id="impR" accept=".json,application/json" hidden></label></div>
      <h2>記録の消去</h2><div class="btns"><button class="btn" id="clear" style="color:var(--ng)">すべての記録を消す</button></div>
      <h2>このアプリについて</h2><p class="small">問題はすべてオリジナルです（過去の出題の論点を参考に作成）。法令の基準日 ${esc(D.lawDate || '')}。合否の目安は ${EXAM.passYear} の基準点による参考値です。誤りに気付いたら問題番号を控えておいてください。</p>
      <p class="small">ホーム画面に追加すると、オフラインでも使え、記録も消えにくくなります（iPhone：共有 → ホーム画面に追加）。</p>`;
    $app.innerHTML = h;
    $app.querySelectorAll('#font button').forEach(b => b.onclick = () => { S.font = b.dataset.v; save(); applyFont(); viewSettings(); });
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
          S.hist = o.state.hist; S.bm = o.state.bm || {}; S.cardsKnown = o.state.cardsKnown || {};
        } else {
          Object.entries(o.state.hist).forEach(([id, arr]) => {
            const cur = S.hist[id] || []; const ts = new Set(cur.map(x => x[0]));
            S.hist[id] = cur.concat(arr.filter(x => !ts.has(x[0]))).sort((a, b) => a[0] - b[0]);
          });
          Object.assign(S.bm, o.state.bm || {}); Object.assign(S.cardsKnown, o.state.cardsKnown || {});
        }
        save(); alert('読み込みました'); viewSettings();
      };
      r.readAsText(f);
    };
    imp($app.querySelector('#impM'), false); imp($app.querySelector('#impR'), true);
    $app.querySelector('#clear').onclick = () => {
      if (!confirm('すべての記録（回答・ブックマーク・覚えたカード）を消します。直前の記録は自動で書き出します。よいですか？')) return;
      exportJSON('_消去前');
      const f = S.font; S = blank(); S.font = f; save(); viewSettings();
    };
  }

  // ---------- ルーター ----------
  function render() {
    clearInterval(timerId);
    const p = (location.hash || '#/').slice(2).split('/');
    switch (p[0]) {
      case '': return viewHome();
      case 'setup': return viewSetup(p[1] || 'all', p[2]);
      case 'quiz': return viewQuiz();
      case 'result': return viewResult();
      case 'stats': return viewStats();
      case 'cards': return viewCards();
      case 'oqset': return viewOqSet(p[1] || 'keikaku');
      case 'oq': return viewOq();
      case 'jr': return viewJr(p[1]);
      case 'settings': return viewSettings();
      default: return viewHome();
    }
  }
  // 上の帯：作品カードは手元版（データがあるとき）だけ。実例集があれば帯に出す
  const nav = document.querySelector('.bar nav');
  const navCards = nav && nav.querySelector('a[href="#/cards"]');
  if (navCards && !(D.cards || []).length) navCards.remove();
  if (nav && JR.length) { const a = document.createElement('a'); a.href = '#/jr'; a.textContent = '実例集'; nav.insertBefore(a, nav.firstChild); }
  window.addEventListener('hashchange', render);
  render();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
