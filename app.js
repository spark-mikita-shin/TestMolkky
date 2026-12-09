'use strict';
/* =========================================================
   モルック スコア
   ・ルール：1本なら その数字、2本以上なら 本数が 点数
             ぴったり50で 勝ち／50を こえたら 25点に もどる
             3回 続けて ミスで しっかく（または 0点に もどる）
   ・データは この スマホの 中だけ（localStorage）
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
function el(tag, attrs = {}, ...kids){
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})){
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked' || k === 'disabled') e[k] = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const fmtDate = ts => { const d = new Date(ts); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}） ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const fmtDur = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60}分`; };
const TEAM_COLORS = [{c: 'var(--a)', soft: 'var(--a-soft)', dark: 'var(--a-dark)', hex: '#ff6b6b'}, {c: 'var(--b)', soft: 'var(--b-soft)', dark: 'var(--b-dark)', hex: '#4d96ff'}];
const teamStyle = i => `--tc:${TEAM_COLORS[i].c};--soft:${TEAM_COLORS[i].soft};--dark:${TEAM_COLORS[i].dark}`;

let toastT;
function toast(msg, ms = 2200){
  let t = $('#toast');
  if (!t){ t = el('div', {id: 'toast', class: 'toast'}); document.body.append(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms);
}

/* ===== 保存 ===== */
const STORE = 'molkky-v1';
const db = (() => {
  const d = {records: [], current: null, lastTeams: null};
  try{ return Object.assign(d, JSON.parse(localStorage.getItem(STORE) || '{}')); }catch(e){ return d; }
})();
function save(){ try{ localStorage.setItem(STORE, JSON.stringify(db)); }catch(e){ toast('保存できませんでした'); } }

/* ===== ルール ===== */
const DEF_SETTINGS = {target: 50, bust: 25, missLimit: 3, missRule: 'lose', legs: 1};
const teamName = (m, i) => m.teams[i].name || (i === 0 ? 'チームA' : 'チームB');
const legsToWin = m => Math.ceil(m.settings.legs / 2);
function computeThrow(st, S, t, inp){
  const pts = inp.kind === 'miss' ? 0 : inp.kind === 'one' ? inp.pin : inp.count;
  const before = st.score[t];
  let after = before + pts, ev = null, miss = pts === 0 ? st.miss[t] + 1 : 0;
  if (after > S.target){ after = S.bust; ev = 'bust'; }
  if (after === S.target) ev = 'win';
  else if (miss >= S.missLimit){
    if (S.missRule === 'lose') ev = 'out';
    else { after = 0; miss = 0; ev = 'zero'; }
  }
  return {pts, before, after, miss, ev};
}
function legState(m, li){
  const S = m.settings, leg = m.legs[li];
  const st = {score: [0, 0], miss: [0, 0], pIdx: [0, 0], turn: leg.first, winner: null, n: [0, 0]};
  for (const th of leg.throws){
    const t = th.t;
    st.score[t] = th.after; st.miss[t] = th.missAfter; st.pIdx[t]++; st.n[t]++;
    if (th.ev === 'win') st.winner = t;
    if (th.ev === 'out') st.winner = 1 - t;
    st.turn = st.winner == null ? 1 - t : null;
  }
  return st;
}
const playerName = (m, t, pIdx) => { const mem = m.teams[t].members; return mem.length ? mem[pIdx % mem.length] : null; };
function legWins(m){
  const w = [0, 0];
  for (const l of m.legs) if (l.winner != null) w[l.winner]++;
  return w;
}

/* ===== ピンの絵（ドット） ===== */
function pinSVG(n, opt = {}){
  const wood = opt.fallen ? '#cfa36a' : '#ecc48e', dark = '#9c6b3a';
  return `<svg viewBox="0 0 16 20" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="5" width="10" height="14" fill="${wood}"/>
    <rect x="3" y="5" width="2" height="14" fill="#f6dbb0"/>
    <rect x="11" y="5" width="2" height="14" fill="#d9a86b"/>
    <polygon points="3,5 13,2 13,5" fill="${dark}"/>
    <rect x="2" y="4" width="1" height="16" fill="#3b2a1a"/><rect x="13" y="1" width="1" height="19" fill="#3b2a1a"/>
    <rect x="2" y="19" width="12" height="1" fill="#3b2a1a"/>
    <polygon points="2,4 13,1 14,1 14,2 3,5 2,5" fill="#3b2a1a"/>
    <rect x="4" y="8" width="8" height="7" fill="#fff8e7"/>
    <text x="8" y="14" font-size="${n >= 10 ? 5.6 : 6.5}" text-anchor="middle" font-family="DotGothic16,monospace" fill="#3b2a1a">${n ?? ''}</text>
  </svg>`;
}

/* ===== 画面の切り替え ===== */
function go(h){ if (location.hash === h) route(); else location.hash = h; }
let stopView = null;
function route(){
  if (stopView){ try{ stopView(); }catch(e){} stopView = null; }
  document.querySelectorAll('.overlay,.confetti').forEach(x => x.remove());
  const [v, id] = location.hash.replace(/^#\/?/, '').split('/');
  window.scrollTo(0, 0);
  if (v === 'setup') return showSetup();
  if (v === 'cpu-setup') return showCpuSetup();
  if (v === 'cpu' && db.cpuCurrent) return showCpuGame();
  if (v === 'game' && db.current) return showGame();
  if (v === 'result' && id) return showResult(id);
  if (v === 'records') return showRecords();
  if (v === 'record' && id) return showRecord(id);
  if (v === 'replay' && id) return showReplay(id);
  showHome();
}
window.addEventListener('hashchange', route);
const view = (...kids) => $('#app').replaceChildren(el('div', {class: 'view'}, ...kids));

/* ===== ホーム ===== */
function showHome(){
  const recent = [...db.records].sort((a, b) => b.startedAt - a.startedAt).slice(0, 3);
  view(
    el('div', {class: 'logo'},
      el('div', {class: 'pins'}, [7, 9, 8, 5, 11, 12, 6].map((n, i) => el('span', {style: `width:${i === 3 ? 34 : 28}px;display:inline-block`, html: pinSVG(n)}))),
      el('h1', {}, 'モルック スコア'),
      el('p', {class: 'sub'}, 'てんすう計算は おまかせ！')),
    el('div', {class: 'menu'},
      db.current ? el('button', {class: 'btn big resume', onclick: () => go('#/game')}, '▶ しあいの つづき') : null,
      el('button', {class: 'btn big green', onclick: () => go('#/setup')}, '＋ あたらしい しあい（点数けいさん）'),
      db.cpuCurrent ? el('button', {class: 'btn big resume', onclick: () => go('#/cpu')}, '▶ VS コンピューターの つづき') : null,
      el('button', {class: 'btn big blue', onclick: () => go('#/cpu-setup')}, '★ VS コンピューター（ゲーム）'),
      el('button', {class: 'btn big', onclick: () => go('#/records')}, `きろく（${db.records.length}）`),
      el('button', {class: 'btn big ghost', onclick: showRules}, 'ルールを みる')),
    recent.length ? el('div', {class: 'box'}, el('h2', {}, 'さいきんの しあい'),
      recent.map(r => el('div', {class: 'rec-mini', onclick: () => go('#/record/' + r.id)},
        el('span', {style: 'color:var(--muted);font-size:12px'}, fmtDate(r.startedAt).split(' ')[0]),
        el('span', {style: 'flex:1'}, `${teamName(r, 0)} vs ${teamName(r, 1)}`),
        el('span', {class: 'crown'}, r.winner != null ? `★${teamName(r, r.winner)}` : '')))) : null,
    el('p', {class: 'note', style: 'text-align:center;color:#fff;text-shadow:1px 1px 0 #3b2a1a'}, 'オフラインでも つかえます')
  );
}
function showRules(){
  const o = el('div', {class: 'overlay', onclick: e => { if (e.target === o) o.remove(); }},
    el('div', {class: 'box', style: 'text-align:left'},
      el('h2', {}, 'モルックの ルール（かんたん）'),
      el('p', {style: 'line-height:1.9;font-size:14px;margin:0'},
        '・1本だけ たおれたら、その ピンの 数字が 点数', el('br'),
        '・2本いじょう たおれたら、たおれた 本数が 点数', el('br'),
        '・ぴったり 50点に なったら かち！', el('br'),
        '・50点を こえたら 25点に もどる', el('br'),
        '・3回 れんぞくで 1本も たおれないと しっかく', el('br'),
        '・たおれた ピンは その場で たてなおす'),
      el('div', {style: 'margin-top:12px'}, el('button', {class: 'btn', onclick: () => o.remove()}, 'とじる'))));
  document.body.append(o);
}

/* ===== しあいの 準備 ===== */
function showSetup(){
  const last = db.lastTeams;
  const st = {
    teams: last ? JSON.parse(JSON.stringify(last)) : [{name: '', members: []}, {name: '', members: []}],
    first: 0, settings: {...DEF_SETTINGS, ...(db.lastSettings || {})}, place: '',
  };
  for (const t of st.teams) if (!t.members.length) t.members = [];
  const teamBox = i => {
    const t = st.teams[i];
    const list = el('div');
    const drawMem = () => list.replaceChildren(...t.members.map((m, k) => el('div', {class: 'mem'},
      el('span', {class: 'no'}, k + 1),
      el('input', {class: 'inp', value: m, placeholder: `メンバー${k + 1}`, maxlength: '12', oninput: e => t.members[k] = e.target.value}),
      el('button', {class: 'x', 'aria-label': 'けす', onclick: () => { t.members.splice(k, 1); drawMem(); }}, '×'))));
    drawMem();
    return el('div', {class: 'box team-set', style: teamStyle(i)},
      el('h2', {}, el('span', {class: 'tdot'}), i === 0 ? 'チームA' : 'チームB'),
      el('div', {class: 'field'}, el('label', {}, 'チームめい（なしなら ' + (i === 0 ? 'チームA' : 'チームB') + '）'),
        el('input', {class: 'inp', value: t.name, maxlength: '14', placeholder: i === 0 ? 'チームA' : 'チームB', oninput: e => t.name = e.target.value})),
      el('div', {class: 'field'}, el('label', {}, 'メンバー（なげる じゅんばん・こじん戦なら なしでOK）'), list,
        el('button', {class: 'btn small', style: 'margin-top:8px', onclick: () => { t.members.push(''); drawMem(); list.lastChild.querySelector('input').focus(); }}, '＋ メンバー')));
  };
  const seg = (opts, get, set) => {
    const box = el('div', {class: 'seg'});
    const draw = () => box.replaceChildren(...opts.map(([v, l]) => el('button', {class: 'btn' + (get() === v ? ' on' : ''), onclick: () => { set(v); draw(); }}, l)));
    draw(); return box;
  };
  view(
    el('div', {class: 'g-head'}, el('button', {class: 'btn small', onclick: () => go('#/')}, '‹ もどる'), el('span', {}, 'しあいの じゅんび'), el('span')),
    teamBox(0), teamBox(1),
    el('div', {class: 'box'},
      el('h2', {}, 'せってい'),
      el('div', {class: 'field'}, el('label', {}, 'せんこう'), seg([[0, 'チームA'], [1, 'チームB'], [-1, 'ランダム']], () => st.first, v => st.first = v)),
      el('div', {class: 'field'}, el('label', {}, 'セット数'), seg([[1, '1セット'], [3, '3セット（2勝）'], [5, '5セット（3勝）']], () => st.settings.legs, v => st.settings.legs = v)),
      el('div', {class: 'field'}, el('label', {}, '3回 れんぞく ミスしたら'), seg([['lose', 'しっかく（公式）'], ['zero', '0点に もどる']], () => st.settings.missRule, v => st.settings.missRule = v)),
      el('div', {class: 'field'}, el('label', {}, 'ばしょ・メモ（なくてもOK）'), el('input', {class: 'inp', maxlength: '30', placeholder: 'れい：〇〇こうえん', oninput: e => st.place = e.target.value}))),
    el('button', {class: 'btn big gold', onclick: () => {
      const teams = st.teams.map(t => ({name: t.name.trim(), members: t.members.map(s => s.trim()).filter(Boolean)}));
      const first = st.first === -1 ? (Math.random() < .5 ? 0 : 1) : st.first;
      db.lastTeams = teams; db.lastSettings = st.settings;
      db.current = {id: uid(), startedAt: Date.now(), endedAt: null, place: st.place.trim(), memo: '', settings: {...st.settings}, teams,
        legs: [{first, throws: [], winner: null}], done: false, winner: null};
      save();
      if (st.first === -1) toast(`せんこうは ${teamName(db.current, first)}！`);
      go('#/game');
    }}, 'しあい スタート！')
  );
}

/* ===== しあい ===== */
function showGame(){
  const m = db.current;
  const inp = {kind: 'one', pin: null, count: null};
  let showAll = false;
  const legIdx = () => m.legs.length - 1;

  function render(){
    const li = legIdx(), leg = m.legs[li], st = legState(m, li), S = m.settings, wins = legWins(m);
    const t = st.turn;
    const boards = el('div', {class: 'boards'}, [0, 1].map(i => {
      const left = S.target - st.score[i];
      const nextP = playerName(m, i, st.pIdx[i]);
      const blocks = Array.from({length: 10}, (_, k) => {
        const v = st.score[i] - k * 5;
        return el('i', {class: v >= 5 ? 'on' : v > 0 ? 'half' : ''});
      });
      return el('div', {class: 'board' + (t === i ? ' now' : ''), style: teamStyle(i)},
        t === i ? el('div', {class: 'arrow'}, '▼') : null,
        S.legs > 1 ? el('div', {class: 'won'}, '★'.repeat(wins[i])) : null,
        el('div', {class: 'tn'}, teamName(m, i)),
        el('div', {class: 'pn'}, nextP ? `つぎ：${nextP}` : ''),
        el('div', {class: 'sc'}, st.score[i]),
        el('div', {class: 'left'}, left > 0 ? `あと ${left}` : 'ゴール！'),
        el('div', {class: 'bar'}, blocks),
        el('div', {class: 'miss'}, Array.from({length: S.missLimit}, (_, k) => el('b', {class: k < st.miss[i] ? 'on' : ''}, k < st.miss[i] ? '×' : ''))));
    }));
    const who = t != null ? (playerName(m, t, st.pIdx[t]) ? `${teamName(m, t)}：${playerName(m, t, st.pIdx[t])} さん の ばん` : `${teamName(m, t)} の ばん`) : '';

    // 入力
    const tabs = el('div', {class: 'tabs3'}, [['one', '1本 たおれた'], ['multi', '2本いじょう'], ['miss', 'ミス（0本）']].map(([k, l]) =>
      el('button', {class: 'btn' + (inp.kind === k ? ' on' : ''), onclick: () => { inp.kind = k; render(); }}, l)));
    let body;
    if (inp.kind === 'one'){
      const rows = [[7, 9, 8], [5, 11, 12, 6], [3, 10, 4], [1, 2]];
      body = el('div', {}, el('div', {class: 'formation'}, rows.map(r => el('div', {class: 'r'}, r.map(n =>
        el('button', {class: 'pinbtn' + (inp.pin === n ? ' on' : ''), 'aria-label': `${n}ばん`, html: pinSVG(n), onclick: () => { inp.pin = inp.pin === n ? null : n; render(); }}))))),
        el('p', {class: 'note', style: 'text-align:center;margin:0'}, 'たおれた ピンを タップ（ならびは モルックの はじめの かたち）'));
    } else if (inp.kind === 'multi'){
      body = el('div', {}, el('div', {class: 'counts'}, Array.from({length: 11}, (_, k) => k + 2).map(n =>
        el('button', {class: 'btn' + (inp.count === n ? ' on' : ''), onclick: () => { inp.count = inp.count === n ? null : n; render(); }}, n))),
        el('p', {class: 'note', style: 'text-align:center;margin:0'}, 'たおれた 本数を えらんでね（本数＝点数）'));
    } else body = el('div', {class: 'missbox'}, '1本も たおれなかった…', el('br'), el('small', {style: 'font-size:13px;color:var(--muted)'}, `いま ${st.miss[t] ?? 0}回 れんぞく ミス`));

    // 結果の よそう
    let ready = t != null && (inp.kind === 'miss' || (inp.kind === 'one' && inp.pin) || (inp.kind === 'multi' && inp.count));
    let prev = el('div', {class: 'preview'}, ready ? '' : 'たおれた ピンを えらんでね');
    if (ready){
      const r = computeThrow(st, S, t, inp);
      const msg = {bust: `${S.target}を こえるので ${S.bust}点に もどります`, win: 'ぴったり！ これで かち！', out: `${S.missLimit}回 れんぞく ミスで しっかく…`, zero: `${S.missLimit}回 れんぞく ミスで 0点に もどります`}[r.ev];
      prev = el('div', {class: 'preview' + (r.ev === 'win' ? ' good' : '')}, `+${r.pts}点 → ${r.after}点`, msg ? el('small', {}, msg) : null);
    }
    const recent = [...leg.throws].reverse();
    const logList = el('ul', {class: 'log'}, (showAll ? recent : recent.slice(0, 5)).map(th => logItem(m, th)));

    view(
      el('div', {class: 'g-head'},
        el('button', {class: 'btn small', onclick: () => go('#/')}, '‹ ホーム'),
        el('span', {}, S.legs > 1 ? `SET ${li + 1}・${wins[0]}-${wins[1]}` : `${m.place || 'しあいちゅう'}`),
        el('button', {class: 'btn small', onclick: gameMenu}, '⋯')),
      boards,
      el('div', {class: 'turn'}, who),
      el('div', {class: 'box'}, tabs, body, prev,
        el('div', {class: 'row'},
          el('button', {class: 'btn ghost', disabled: !leg.throws.length, onclick: undo}, '↶ とりけし'),
          el('button', {class: 'btn gold', style: 'flex:2;font-size:20px', disabled: !ready, onclick: commit}, 'けってい'))),
      leg.throws.length ? el('div', {class: 'box'}, el('h2', {}, 'なげた きろく'), logList,
        leg.throws.length > 5 ? el('button', {class: 'btn small', style: 'margin-top:8px', onclick: () => { showAll = !showAll; render(); }}, showAll ? 'すくなく' : `ぜんぶ みる（${leg.throws.length}）`) : null) : null
    );
  }
  function commit(){
    const li = legIdx(), leg = m.legs[li], st = legState(m, li), t = st.turn;
    if (t == null) return;
    const r = computeThrow(st, m.settings, t, inp);
    const mem = m.teams[t].members;
    leg.throws.push({t, p: mem.length ? st.pIdx[t] % mem.length : null, kind: inp.kind, pin: inp.kind === 'one' ? inp.pin : null,
      count: inp.kind === 'multi' ? inp.count : inp.kind === 'one' ? 1 : 0, pts: r.pts, before: r.before, after: r.after, missAfter: r.miss, ev: r.ev, ts: Date.now()});
    inp.kind = 'one'; inp.pin = null; inp.count = null;
    if (navigator.vibrate) try{ navigator.vibrate(r.ev ? 40 : 10); }catch(e){}
    if (r.ev === 'bust') toast(`おしい！ ${m.settings.bust}点に もどった`);
    if (r.ev === 'zero') toast('3回 ミスで 0点に もどった');
    if (r.ev === 'win' || r.ev === 'out'){
      leg.winner = r.ev === 'win' ? t : 1 - t;
      save(); render(); legEnd(leg.winner, r.ev);
      return;
    }
    save(); render();
  }
  function undo(){
    const leg = m.legs[legIdx()];
    const th = leg.throws.pop();
    if (!th) return;
    leg.winner = null;
    save(); render(); toast('ひとつ もどしました');
  }
  function legEnd(w, ev){
    const wins = legWins(m), need = legsToWin(m);
    const matchOver = wins[w] >= need;
    confetti(w);
    const o = el('div', {class: 'overlay'}, el('div', {class: 'box', style: teamStyle(w)},
      el('div', {style: 'font-size:14px;color:var(--muted)'}, m.settings.legs > 1 ? `SET ${m.legs.length}` : ''),
      el('div', {class: 'bigwin'}, 'WIN!'),
      el('div', {style: 'font-size:22px;color:var(--dark)'}, teamName(m, w)),
      ev === 'out' ? el('p', {class: 'note'}, `${teamName(m, 1 - w)}が 3回 れんぞく ミス`) : null,
      m.settings.legs > 1 ? el('p', {style: 'font-size:18px'}, `${teamName(m, 0)} ${wins[0]} - ${wins[1]} ${teamName(m, 1)}`) : null,
      el('div', {class: 'row', style: 'margin-top:12px'},
        el('button', {class: 'btn ghost', onclick: () => { o.remove(); undo(); }}, '↶ とりけし'),
        matchOver
          ? el('button', {class: 'btn gold', onclick: () => { o.remove(); finishMatch(w); }}, 'けっかへ')
          : el('button', {class: 'btn gold', onclick: () => {
              o.remove();
              m.legs.push({first: 1 - m.legs[m.legs.length - 1].first, throws: [], winner: null});
              save(); render();
            }}, 'つぎの セットへ'))));
    document.body.append(o);
  }
  function finishMatch(w){
    m.done = true; m.winner = w; m.endedAt = Date.now();
    db.records = db.records.filter(r => r.id !== m.id);
    db.records.push(m);
    db.current = null;
    save();
    go('#/result/' + m.id);
  }
  function gameMenu(){
    const o = el('div', {class: 'overlay', onclick: e => { if (e.target === o) o.remove(); }}, el('div', {class: 'box'},
      el('h2', {}, 'メニュー'),
      el('div', {class: 'menu', style: 'margin-top:0'},
        el('button', {class: 'btn', onclick: () => { o.remove(); showRules(); }}, 'ルールを みる'),
        el('button', {class: 'btn', onclick: () => { o.remove(); go('#/'); }}, 'ちゅうだん（あとで つづきから）'),
        el('button', {class: 'btn red', onclick: () => {
          if (!confirm('この しあいを やめて けしますか？')) return;
          db.current = null; save(); o.remove(); go('#/');
        }}, 'しあいを やめる（きろくしない）'),
        el('button', {class: 'btn ghost', onclick: () => o.remove()}, 'とじる'))));
    document.body.append(o);
  }
  render();
  const cl = m.legs[legIdx()];
  if (cl.winner != null){ const lt = cl.throws[cl.throws.length - 1]; legEnd(cl.winner, lt ? lt.ev : 'win'); }
}
function logItem(m, th){
  const p = th.p != null ? m.teams[th.t].members[th.p] : null;
  const how = th.kind === 'miss' ? 'ミス' : th.kind === 'one' ? `${th.pin}ばん 1本` : `${th.count}本`;
  const ev = {bust: '25点に もどる', win: 'ぴったり50！', out: 'しっかく', zero: '0点に もどる'}[th.ev];
  return el('li', {style: teamStyle(th.t)}, el('span', {class: 'tag'}),
    el('span', {class: 'who'}, `${teamName(m, th.t)}${p ? '・' + p : ''}　${how}`, ev ? el('span', {class: 'ev'}, `　${ev}`) : null),
    el('span', {class: 'pt'}, `+${th.pts} → ${th.after}`));
}
function confetti(team){
  const box = el('div', {class: 'confetti'});
  const cols = ['#ffcf3f', TEAM_COLORS[team].hex, '#58c26a', '#ffffff', '#ff9ad5'];
  for (let i = 0; i < 60; i++) box.append(el('i', {style: `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-duration:${1.8 + Math.random() * 1.8}s;animation-delay:${Math.random() * .6}s`}));
  document.body.append(box);
  setTimeout(() => box.remove(), 4500);
}

/* ===== 成績 ===== */
function stats(m){
  const res = [0, 1].map(t => {
    const mem = m.teams[t].members;
    const rows = new Map();
    const key = p => p != null && mem.length ? mem[p] : teamName(m, t);
    for (const leg of m.legs) for (const th of leg.throws){
      if (th.t !== t) continue;
      const k = key(th.p);
      const r = rows.get(k) || {name: k, n: 0, pts: 0, miss: 0, max: 0, bust: 0};
      r.n++; r.pts += th.pts; if (th.pts === 0) r.miss++; r.max = Math.max(r.max, th.pts); if (th.ev === 'bust') r.bust++;
      rows.set(k, r);
    }
    return [...rows.values()];
  });
  return res;
}
function statsTable(m){
  const s = stats(m);
  return el('table', {class: 'st'},
    el('tr', {}, el('th', {}, 'なまえ'), el('th', {}, 'かいすう'), el('th', {}, 'へいきん'), el('th', {}, 'さいこう'), el('th', {}, 'ミス')),
    [0, 1].flatMap(t => s[t].map(r => el('tr', {style: teamStyle(t)},
      el('td', {}, el('span', {class: 'tdot', style: 'width:10px;height:10px;margin-right:4px;vertical-align:-1px'}), r.name),
      el('td', {}, r.n), el('td', {}, r.n ? (r.pts / r.n).toFixed(1) : '-'), el('td', {}, r.max), el('td', {}, r.miss)))));
}
function legScoreText(m){
  return m.legs.map(l => { const s = legState(m, m.legs.indexOf(l)); return `${s.score[0]}-${s.score[1]}`; }).join(' / ');
}

/* ===== 結果 ===== */
function showResult(id){
  const m = db.records.find(r => r.id === id);
  if (!m) return go('#/');
  const w = m.winner, wins = legWins(m);
  view(
    el('div', {class: 'box', style: 'text-align:center;' + teamStyle(w)},
      el('div', {style: 'font-size:56px;line-height:1', html: trophySVG()}),
      el('div', {class: 'bigwin'}, 'ゆうしょう！'),
      el('div', {style: 'font-size:26px;color:var(--dark)'}, teamName(m, w)),
      el('p', {style: 'font-size:18px;margin:10px 0 0'}, m.settings.legs > 1 ? `${wins[0]} - ${wins[1]}（${legScoreText(m)}）` : `${teamName(m, 0)} ${legScoreText(m).replace('-', ' - ')} ${teamName(m, 1)}`),
      el('p', {class: 'note'}, `${fmtDate(m.startedAt)}・${fmtDur(m.endedAt - m.startedAt)}`)),
    el('button', {class: 'btn big gold', onclick: () => go('#/replay/' + m.id)}, '▶ ドットで リプレイを みる'),
    el('div', {class: 'box'}, el('h2', {}, 'せいせき'), statsTable(m)),
    el('div', {class: 'row'},
      el('button', {class: 'btn green', onclick: () => rematch(m)}, 'もう いっせん'),
      el('button', {class: 'btn', onclick: () => go('#/record/' + m.id)}, 'きろくを みる')),
    el('div', {class: 'row', style: 'margin-top:10px'}, el('button', {class: 'btn ghost', onclick: () => go('#/')}, 'ホームへ')));
  setTimeout(() => confetti(w), 200);
}
function trophySVG(){
  return `<svg viewBox="0 0 16 16" width="80" height="80" shape-rendering="crispEdges"><g fill="#3b2a1a"><rect x="3" y="1" width="10" height="1"/><rect x="2" y="2" width="1" height="5"/><rect x="13" y="2" width="1" height="5"/><rect x="0" y="2" width="2" height="1"/><rect x="14" y="2" width="2" height="1"/><rect x="0" y="3" width="1" height="3"/><rect x="15" y="3" width="1" height="3"/><rect x="1" y="6" width="2" height="1"/><rect x="13" y="6" width="2" height="1"/><rect x="3" y="7" width="1" height="1"/><rect x="12" y="7" width="1" height="1"/><rect x="4" y="8" width="8" height="1"/><rect x="7" y="9" width="2" height="3"/><rect x="4" y="12" width="8" height="1"/><rect x="4" y="13" width="1" height="2"/><rect x="11" y="13" width="1" height="2"/><rect x="4" y="15" width="8" height="1"/></g><g fill="#ffcf3f"><rect x="3" y="2" width="10" height="5"/><rect x="4" y="7" width="8" height="1"/><rect x="5" y="13" width="6" height="2"/></g><rect x="4" y="2" width="2" height="4" fill="#fff3b0"/></svg>`;
}
function rematch(m){
  if (m.mode === 'cpu') return startCpuMatch(m.teams[0].name, m.level, {...m.settings}, 1 - m.legs[0].first);
  db.current = {id: uid(), startedAt: Date.now(), endedAt: null, place: m.place || '', memo: '', settings: {...m.settings},
    teams: JSON.parse(JSON.stringify(m.teams)), legs: [{first: 1 - m.legs[0].first, throws: [], winner: null}], done: false, winner: null};
  save(); go('#/game');
}

/* ===== きろく ===== */
function showRecords(){
  const list = [...db.records].sort((a, b) => b.startedAt - a.startedAt);
  view(
    el('div', {class: 'g-head'}, el('button', {class: 'btn small', onclick: () => go('#/')}, '‹ ホーム'), el('span', {}, `きろく（${list.length}）`),
      el('button', {class: 'btn small', onclick: backupMenu}, 'バックアップ')),
    list.length ? list.map(r => {
      const s = r.legs.map((l, i) => legState(r, i));
      const wins = legWins(r);
      const sc = r.settings.legs > 1 ? [wins[0], wins[1]] : [s[0].score[0], s[0].score[1]];
      return el('button', {class: 'box rec', onclick: () => go('#/record/' + r.id)},
        el('div', {class: 'd'}, r.mode === 'cpu' ? el('span', {class: 'cpu-tag'}, 'ゲーム') : null, `${fmtDate(r.startedAt)}${r.place ? '・' + r.place : ''}`),
        el('div', {class: 'vs'},
          el('span', {class: 't', style: 'color:var(--a-dark)'}, (r.winner === 0 ? '★' : '') + teamName(r, 0)),
          el('span', {class: 's'}, `${sc[0]} - ${sc[1]}`),
          el('span', {class: 't r', style: 'color:var(--b-dark)'}, teamName(r, 1) + (r.winner === 1 ? '★' : ''))),
        r.memo ? el('div', {class: 'd', style: 'margin-top:4px'}, r.memo) : null);
    }) : el('div', {class: 'box', style: 'text-align:center'}, 'まだ きろくが ありません'));
}
function showRecord(id){
  const m = db.records.find(r => r.id === id);
  if (!m) return go('#/records');
  const wins = legWins(m);
  view(
    el('div', {class: 'g-head'}, el('button', {class: 'btn small', onclick: () => go('#/records')}, '‹ きろく'), el('span', {}, 'しあいの きろく'), el('span')),
    el('div', {class: 'box'},
      el('div', {class: 'note', style: 'margin:0'}, `${fmtDate(m.startedAt)}・${fmtDur((m.endedAt || m.startedAt) - m.startedAt)}`),
      el('div', {class: 'rec', style: 'margin:6px 0 0'}, el('div', {class: 'vs'},
        el('span', {class: 't', style: 'color:var(--a-dark)'}, (m.winner === 0 ? '★' : '') + teamName(m, 0)),
        el('span', {class: 's'}, m.settings.legs > 1 ? `${wins[0]} - ${wins[1]}` : legScoreText(m).replace('-', ' - ')),
        el('span', {class: 't r', style: 'color:var(--b-dark)'}, teamName(m, 1) + (m.winner === 1 ? '★' : '')))),
      [0, 1].map(t => m.teams[t].members.length ? el('div', {class: 'note'}, `${teamName(m, t)}：${m.teams[t].members.join('、')}`) : null),
      el('div', {class: 'field'}, el('label', {}, 'ばしょ'), el('input', {class: 'inp', value: m.place || '', maxlength: '30', onchange: e => { m.place = e.target.value; save(); }})),
      el('div', {class: 'field'}, el('label', {}, 'メモ'), el('input', {class: 'inp', value: m.memo || '', maxlength: '60', placeholder: 'れい：さいごの 12ばんが きまった！', onchange: e => { m.memo = e.target.value; save(); toast('メモを ほぞんしました'); }}))),
    el('button', {class: 'btn big gold', onclick: () => go('#/replay/' + m.id)}, '▶ ドットで リプレイ'),
    m.legs.map((l, i) => {
      const cv = el('canvas', {class: 'chart'});
      requestAnimationFrame(() => drawChart(cv, m, i));
      return el('div', {class: 'box'}, el('h2', {}, m.legs.length > 1 ? `SET ${i + 1}` : 'てんすうの うつりかわり'), cv,
        el('div', {class: 'legend'}, [0, 1].map(t => el('span', {style: teamStyle(t)}, el('i', {class: 'tdot'}), teamName(m, t)))),
        el('details', {style: 'margin-top:8px'}, el('summary', {style: 'font-size:14px'}, `なげた きろく（${l.throws.length}）`), el('ul', {class: 'log'}, l.throws.map(th => logItem(m, th)))));
    }),
    el('div', {class: 'box'}, el('h2', {}, 'せいせき'), statsTable(m)),
    el('div', {class: 'row'},
      el('button', {class: 'btn green', onclick: () => rematch(m)}, 'この メンバーで もう いっせん'),
      el('button', {class: 'btn red', onclick: () => {
        if (!confirm('この きろくを けしますか？')) return;
        db.records = db.records.filter(r => r.id !== m.id); save(); go('#/records');
      }}, 'けす')));
}
function drawChart(cv, m, li){
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext('2d'); c.scale(dpr, dpr);
  const S = m.settings, leg = m.legs[li];
  const pad = 22, n = Math.max(1, leg.throws.length);
  const X = i => pad + (W - pad - 8) * i / n, Y = v => H - 16 - (H - 30) * v / S.target;
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  c.font = '10px DotGothic16,monospace'; c.fillStyle = '#8a7258';
  for (const v of [0, 25, 50]){ c.fillRect(pad, Math.round(Y(v)), W - pad - 8, 1); c.fillText(v, 2, Y(v) + 3); }
  const cols = ['#ff6b6b', '#4d96ff'], last = [0, 0], pts = [[[0, 0]], [[0, 0]]];
  leg.throws.forEach((th, i) => { last[th.t] = th.after; pts[th.t].push([i + 1, th.after]); });
  for (const t of [0, 1]){
    c.fillStyle = cols[t];
    let [pi, pv] = pts[t][0];
    for (const [i, v] of pts[t].slice(1)){
      // かいだん状の線
      c.fillRect(X(pi), Math.round(Y(pv)) - 1, X(i) - X(pi), 3);
      c.fillRect(X(i) - 1, Math.min(Y(pv), Y(v)) - 1, 3, Math.abs(Y(v) - Y(pv)) + 3);
      pi = i; pv = v;
    }
    for (const [i, v] of pts[t]) { c.fillStyle = '#3b2a1a'; c.fillRect(X(i) - 3, Y(v) - 3, 7, 7); c.fillStyle = cols[t]; c.fillRect(X(i) - 2, Y(v) - 2, 5, 5); }
  }
}
function backupMenu(){
  const o = el('div', {class: 'overlay', onclick: e => { if (e.target === o) o.remove(); }}, el('div', {class: 'box'},
    el('h2', {}, 'バックアップ'),
    el('p', {class: 'note'}, 'きろくは この スマホの 中だけに ほぞんされます。きしゅへんこうの まえに かきだしてね。'),
    el('div', {class: 'menu', style: 'margin-top:10px'},
      el('button', {class: 'btn', onclick: () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(db)], {type: 'application/json'}));
        const a = el('a', {href: url, download: `molkky-backup-${new Date().toISOString().slice(0, 10)}.json`});
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      }}, 'かきだす'),
      el('button', {class: 'btn', onclick: () => {
        const i = el('input', {type: 'file', accept: '.json,application/json'});
        i.onchange = async () => {
          try{
            const d = JSON.parse(await i.files[0].text());
            if (!Array.isArray(d.records)) throw 0;
            if (!confirm('いまの データを バックアップで おきかえますか？')) return;
            Object.assign(db, d); save(); o.remove(); toast('もどしました'); route();
          }catch(e){ toast('よみこめませんでした'); }
        };
        i.click();
      }}, 'よみこむ'),
      el('button', {class: 'btn ghost', onclick: () => o.remove()}, 'とじる'))));
  document.body.append(o);
}

/* ===== 起動 ===== */
window.addEventListener('load', () => {
  route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
});
