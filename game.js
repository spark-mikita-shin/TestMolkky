'use strict';
/* =========================================================
   VS コンピューター（ゲームモード）
   ・上から見た フィールドで、ねらう場所を タップして なげる
   ・まるい わ（ねらいの ぶれ）が 小さい時に なげると 正確
   ・ピンは ぶつかると たおれ、ほかの ピンも まきこむ（ドミノ）
   ・たおれた ピンは その場で 立てなおす（ほんものの ルールと同じ）
   ・あいては やさしい／ふつう／つよい
   ========================================================= */
const PHY = {R: .03, RD: .042, H: .065, SR: .024, MU_STICK: 2.6, MU_PIN: 3.2, DT: 1 / 200};
const LEVELS = {
  easy:   {name: 'やさしい', cpu: 'ころすけ',  sigma: .17,  samples: 2, pickRandom: .45, smart: false, desc: 'のんびり なげる。ねらいも ゆるめ'},
  normal: {name: 'ふつう',   cpu: 'ぽんた',    sigma: .085, samples: 4, pickRandom: .1,  smart: true,  desc: 'しっかり ねらう。50点も 考える'},
  hard:   {name: 'つよい',   cpu: 'モルック名人', sigma: .038, samples: 7, pickRandom: 0, smart: true,  desc: 'ほぼ ねらいどおり。手ごわい'},
};
const POWERS = [{k: 'weak', name: 'よわく', s: [.05, .16]}, {k: 'mid', name: 'ふつう', s: [.15, .34]}, {k: 'strong', name: 'つよく', s: [.32, .62]}];

function formation(){
  const rows = [[1, 2], [3, 10, 4], [5, 11, 12, 6], [7, 9, 8]], pins = [];
  rows.forEach((r, k) => r.forEach((n, i) => pins.push({n, x: (i - (r.length - 1) / 2) * .075, y: 3.5 + (k - 1.5) * .066})));
  return pins;
}

/* ===== ものりの けいさん ===== */
class Sim {
  constructor(pins, land, slide){
    this.pins = pins.map(p => ({n: p.n, x: p.x, y: p.y, up: true, vx: 0, vy: 0, ang: 0}));
    const d = Math.hypot(land.x, land.y) || 1, ux = land.x / d, uy = land.y / d, v = Math.sqrt(2 * PHY.MU_STICK * slide);
    this.st = {x: land.x, y: land.y, vx: ux * v, vy: uy * v, ang: Math.atan2(uy, ux) + Math.PI / 2};
    this.first = true; this.t = 0; this.done = false; this.hits = 0;
  }
  step(){
    const dt = PHY.DT, st = this.st, pins = this.pins;
    this.t += dt;
    const sp = Math.hypot(st.vx, st.vy);
    if (sp > 0){ const ns = Math.max(0, sp - PHY.MU_STICK * dt); st.vx *= ns / sp; st.vy *= ns / sp; st.x += st.vx * dt; st.y += st.vy * dt; st.ang += ns * dt * 2; }
    // 棒 と ピン
    const hx = Math.cos(st.ang) * PHY.H, hy = Math.sin(st.ang) * PHY.H;
    for (const p of pins){
      const ax = st.x - hx, ay = st.y - hy, bx = 2 * hx, by = 2 * hy;
      const t = Math.max(0, Math.min(1, ((p.x - ax) * bx + (p.y - ay) * by) / (bx * bx + by * by)));
      const qx = ax + bx * t, qy = ay + by * t, dx = p.x - qx, dy = p.y - qy, d = Math.hypot(dx, dy), rr = (p.up ? PHY.R : PHY.RD) + PHY.SR;
      if (d >= rr) continue;
      const nx = d > 1e-6 ? dx / d : st.vx / (sp || 1), ny = d > 1e-6 ? dy / d : st.vy / (sp || 1);
      const rel = (st.vx - p.vx) * nx + (st.vy - p.vy) * ny;
      if (this.first && p.up){ this.knock(p, nx * .6 + st.vx * .5, ny * .6 + st.vy * .5); continue; }
      p.x += nx * (rr - d); p.y += ny * (rr - d);
      if (rel > 0){
        if (p.up) this.knock(p, 0, 0);
        p.vx += nx * rel * 1.1 + st.vx * .15; p.vy += ny * rel * 1.1 + st.vy * .15;
        st.vx *= .5; st.vy *= .5;
      }
    }
    this.first = false;
    // たおれた ピンは すべる
    for (const p of pins){
      if (p.up) continue;
      const s = Math.hypot(p.vx, p.vy);
      if (s > 0){ const ns = Math.max(0, s - PHY.MU_PIN * dt); p.vx *= ns / s; p.vy *= ns / s; p.x += p.vx * dt; p.y += p.vy * dt; }
    }
    // ピン どうし
    for (let i = 0; i < pins.length; i++) for (let j = i + 1; j < pins.length; j++){
      const a = pins[i], b = pins[j];
      const ma = Math.abs(a.vx) + Math.abs(a.vy) > 1e-3, mb = Math.abs(b.vx) + Math.abs(b.vy) > 1e-3;
      if (!ma && !mb) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), rr = (a.up ? PHY.R : PHY.RD) + (b.up ? PHY.R : PHY.RD);
      if (d >= rr || d < 1e-6) continue;
      const nx = dx / d, ny = dy / d, rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      // 立っている ピンに あたったら たおす（よわい時は はねかえる）
      if (b.up && rel > .32) this.knock(b, 0, 0);
      if (a.up && rel > .32) this.knock(a, 0, 0);
      if (!b.up && !a.up){
        const jv = rel * .7; a.vx -= jv * nx; a.vy -= jv * ny; b.vx += jv * nx; b.vy += jv * ny;
      } else if (b.up){ a.vx -= rel * 1.3 * nx; a.vy -= rel * 1.3 * ny; }
      else { b.vx += rel * 1.3 * nx; b.vy += rel * 1.3 * ny; }
      const push = (rr - d) / 2;
      if (!a.up){ a.x -= nx * push; a.y -= ny * push; }
      if (!b.up){ b.x += nx * push; b.y += ny * push; }
    }
    const moving = Math.hypot(st.vx, st.vy) > 1e-3 || pins.some(p => !p.up && Math.hypot(p.vx, p.vy) > 2e-3);
    if (!moving || this.t > 4) this.done = true;
  }
  knock(p, ix, iy){
    p.up = false; this.hits++;
    p.vx += ix; p.vy += iy;
    const s = Math.hypot(p.vx, p.vy);
    p.ang = s > 1e-4 ? Math.atan2(p.vy, p.vx) : Math.random() * Math.PI * 2;
  }
  run(){ while (!this.done) this.step(); return this; }
  get fallen(){ return this.pins.filter(p => !p.up).map(p => p.n); }
}
/* たおれた ピンを その場で 立てなおす */
function restand(pins){
  const out = pins.map(p => ({n: p.n, x: p.up ? p.x : p.x + Math.cos(p.ang) * .05, y: p.up ? p.y : p.y + Math.sin(p.ang) * .05}));
  for (let it = 0; it < 30; it++){
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++){
      const a = out[i], b = out[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-4, need = 2 * PHY.R + .004;
      if (d < need){ const k = (need - d) / 2; a.x -= dx / d * k; a.y -= dy / d * k; b.x += dx / d * k; b.y += dy / d * k; }
    }
  }
  for (const p of out){ p.x = Math.max(-1.6, Math.min(1.6, p.x)); p.y = Math.max(2.4, Math.min(5.8, p.y)); }
  return out;
}
const scoreOf = fallen => fallen.length === 1 ? fallen[0] : fallen.length;
function gauss(){ let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const randIn = ([a, b]) => a + Math.random() * (b - a);

/* ===== コンピューターの かんがえ ===== */
function cpuPlan(m, st, pins, levelKey){
  const L = LEVELS[levelKey], S = m.settings, me = 1, cur = st.score[me], miss = st.miss[me];
  const value = pts => {
    const after = cur + pts;
    if (!L.smart) return pts === 0 ? -4 : pts;
    if (after === S.target) return 1000;
    if (after > S.target) return -(cur - S.bust) * 3 - 30;
    if (pts === 0) return miss >= S.missLimit - 1 ? -800 : -18;
    const left = S.target - after;
    return pts + (left <= 12 ? 8 : 0) + (left === 0 ? 0 : 0);
  };
  // ねらう 候補
  const cand = [];
  for (const p of pins){ cand.push({x: p.x, y: p.y}); cand.push({x: p.x, y: p.y + .05}); }
  const xs = pins.map(p => p.x), ys = pins.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cand.push({x: x0 + (x1 - x0) * i / 2, y: y0 + (y1 - y0) * j / 2});
  const results = [];
  for (const c of cand) for (const pw of POWERS){
    let tot = 0;
    for (let k = 0; k < L.samples; k++){
      const sim = new Sim(pins, {x: c.x + gauss() * L.sigma, y: c.y + gauss() * L.sigma}, randIn(pw.s)).run();
      tot += value(scoreOf(sim.fallen));
    }
    results.push({c, pw, v: tot / L.samples});
  }
  results.sort((a, b) => b.v - a.v);
  if (Math.random() < L.pickRandom) return results[Math.floor(Math.random() * Math.min(12, results.length))];
  return results[0];
}

/* ===== じゅんび画面 ===== */
function showCpuSetup(){
  const st = {level: db.lastCpu?.level || 'normal', name: db.lastCpu?.name || '', first: 0, settings: {...DEF_SETTINGS, legs: 1}};
  const seg = (opts, get, set) => {
    const box = el('div', {class: 'seg'});
    const draw = () => box.replaceChildren(...opts.map(([v, l]) => el('button', {class: 'btn' + (get() === v ? ' on' : ''), onclick: () => { set(v); draw(); }}, l)));
    draw(); return box;
  };
  const lvBox = el('div', {class: 'lv-list'});
  const drawLv = () => lvBox.replaceChildren(...Object.entries(LEVELS).map(([k, L]) =>
    el('button', {class: 'btn lv' + (st.level === k ? ' on' : ''), onclick: () => { st.level = k; drawLv(); }},
      el('b', {}, L.name), el('span', {}, `あいて：${L.cpu}`), el('small', {}, L.desc))));
  drawLv();
  view(
    el('div', {class: 'g-head'}, el('button', {class: 'btn small', onclick: () => go('#/')}, '‹ もどる'), el('span', {}, 'VS コンピューター'), el('span')),
    el('div', {class: 'box'}, el('h2', {}, 'つよさ'), lvBox),
    el('div', {class: 'box'},
      el('div', {class: 'field', style: 'margin-top:0'}, el('label', {}, 'あなたの なまえ'), el('input', {class: 'inp', maxlength: '10', placeholder: 'あなた', value: st.name, oninput: e => st.name = e.target.value})),
      el('div', {class: 'field'}, el('label', {}, 'せんこう'), seg([[0, 'あなた'], [1, 'あいて'], [-1, 'ランダム']], () => st.first, v => st.first = v)),
      el('div', {class: 'field'}, el('label', {}, 'セット数'), seg([[1, '1セット'], [3, '3セット（2勝）']], () => st.settings.legs, v => st.settings.legs = v)),
      el('div', {class: 'field'}, el('label', {}, '3回 れんぞく ミスしたら'), seg([['lose', 'しっかく'], ['zero', '0点に もどる']], () => st.settings.missRule, v => st.settings.missRule = v))),
    el('div', {class: 'box'}, el('h2', {}, 'あそびかた'),
      el('p', {style: 'font-size:14px;line-height:1.9;margin:0'},
        '① ピンの あたりを タップして ねらいを きめる', el('br'),
        '② 「いきおい」を えらぶ（すべる ながさ）', el('br'),
        '③ まるい わが 小さく なった しゅんかんに「なげる！」', el('br'),
        'たおれた ピンは その場で たつので、だんだん ばらけていくよ')),
    el('button', {class: 'btn big gold', onclick: () => {
      const first = st.first === -1 ? (Math.random() < .5 ? 0 : 1) : st.first;
      const L = LEVELS[st.level];
      db.lastCpu = {level: st.level, name: st.name.trim()};
      startCpuMatch(st.name.trim() || 'あなた', st.level, {...st.settings}, first);
      if (st.first === -1) toast(first === 0 ? 'あなたが せんこう！' : `${L.cpu}が せんこう！`);
    }}, 'しあい スタート！'));
}
function startCpuMatch(name, level, settings, first){
  const L = LEVELS[level];
  db.cpuCurrent = {id: uid(), mode: 'cpu', level, startedAt: Date.now(), endedAt: null, place: `VS ${L.cpu}（${L.name}）`, memo: '', settings,
    teams: [{name, members: []}, {name: L.cpu, members: []}], legs: [{first, throws: [], winner: null}], done: false, winner: null, pins: formation()};
  save(); go('#/cpu');
}

/* ===== しあい画面 ===== */
function showCpuGame(){
  const m = db.cpuCurrent;
  if (!m) return go('#/');
  const L = LEVELS[m.level];
  let power = 1, aim = null, phase = 'idle', anim = null, sim = null, raf = 0, last = performance.now(), popup = null, cam = null, cpuAim = null;
  const sfx = makeSfx();
  const cv = el('canvas', {class: 'cpu-cv'});
  const boards = el('div', {class: 'boards cpu-boards'});
  const hint = el('div', {class: 'cpu-hint'});
  const throwB = el('button', {class: 'btn gold cpu-throw', onclick: () => playerThrow()}, 'なげる！');
  const pwBox = el('div', {class: 'seg cpu-pw'});
  const drawPw = () => pwBox.replaceChildren(el('span', {class: 'pw-l'}, 'いきおい'), ...POWERS.map((p, i) => el('button', {class: 'btn' + (power === i ? ' on' : ''), onclick: () => { power = i; drawPw(); }}, p.name)));
  drawPw();
  $('#app').replaceChildren(el('div', {class: 'cpu-wrap'},
    el('div', {class: 'g-head', style: 'padding:calc(8px + env(safe-area-inset-top)) 10px 0'},
      el('button', {class: 'btn small', onclick: () => go('#/')}, '‹ ホーム'),
      el('span', {}, `VS ${L.cpu}（${L.name}）`),
      el('button', {class: 'btn small', onclick: menu}, '⋯')),
    boards,
    el('div', {class: 'cpu-field'}, cv, hint),
    el('div', {class: 'cpu-ctrl'}, pwBox, throwB)));
  const ctx = cv.getContext('2d');
  stopView = () => { cancelAnimationFrame(raf); sfx.close(); };

  const li = () => m.legs.length - 1;
  const state = () => legState(m, li());
  function renderBoards(){
    const st = state(), S = m.settings, wins = legWins(m);
    boards.replaceChildren(...[0, 1].map(i => el('div', {class: 'board' + (st.turn === i ? ' now' : ''), style: teamStyle(i)},
      st.turn === i ? el('div', {class: 'arrow'}, '▼') : null,
      S.legs > 1 ? el('div', {class: 'won'}, '★'.repeat(wins[i])) : null,
      el('div', {class: 'tn'}, teamName(m, i)),
      el('div', {class: 'sc'}, st.score[i]),
      el('div', {class: 'left'}, `あと ${S.target - st.score[i]}`),
      el('div', {class: 'miss'}, Array.from({length: S.missLimit}, (_, k) => el('b', {class: k < st.miss[i] ? 'on' : ''}, k < st.miss[i] ? '×' : ''))))));
    const myTurn = st.turn === 0 && phase === 'idle';
    throwB.disabled = !myTurn || !aim;
    pwBox.querySelectorAll('button').forEach(b => b.disabled = !myTurn);
    hint.textContent = st.turn == null ? '' : st.turn === 0 ? (phase === 'idle' ? (aim ? 'わが 小さい時に「なげる！」' : 'ねらう ばしょを タップ') : '') : (phase === 'think' ? `${L.cpu}が かんがえちゅう…` : '');
  }

  /* カメラ（ピンが ぜんぶ 見える ように） */
  function camTarget(pins){
    const xs = pins.map(p => p.x), ys = pins.map(p => p.y);
    let x0 = Math.min(...xs) - .28, x1 = Math.max(...xs) + .28, y0 = Math.min(...ys) - .38, y1 = Math.max(...ys) + .3;
    const w = Math.max(.9, x1 - x0), h = Math.max(.9, y1 - y0);
    return {cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w, h};
  }
  function frame(now){
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const f = fitCanvas2(cv), W = f.w, H = f.h;
    const pinsNow = sim ? sim.pins : m.pins.map(p => ({...p, up: true}));
    const tgt = camTarget(sim ? sim.pins : m.pins);
    if (!cam) cam = {...tgt};
    for (const k of ['cx', 'cy', 'w', 'h']) cam[k] += (tgt[k] - cam[k]) * Math.min(1, dt * 2.5);
    const sc = Math.min(W / cam.w, H / cam.h);
    const X = x => W / 2 + (x - cam.cx) * sc, Y = y => H / 2 - (y - cam.cy) * sc;
    // しばふ
    ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const cell = Math.max(10, .1 * sc);
    const ox = ((W / 2 - cam.cx * sc) % (cell * 2) + cell * 2) % (cell * 2), oy = ((H / 2 + cam.cy * sc) % (cell * 2) + cell * 2) % (cell * 2);
    ctx.fillStyle = '#7fcf6b'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#76c662';
    for (let y = -cell * 2 + oy; y < H; y += cell) for (let x = -cell * 2 + ox + ((Math.round((y - oy) / cell) & 1) ? cell : 0); x < W; x += cell * 2) ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(cell), Math.ceil(cell));
    // なげる方向の 矢印
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '13px DotGothic16,monospace'; ctx.textAlign = 'center';
    ctx.fillText('▲ なげる人は この下 3.5m', W / 2, H - 10);

    // 結果の アニメ
    if (anim && anim.type === 'fly'){
      anim.t += dt;
      const p = Math.min(1, anim.t / .7);
      if (p >= 1){ anim = null; sim = new Sim(m.pins, anim0.land, anim0.slide); phase = 'roll'; lastHits = 0; }
    }
    if (sim && phase === 'roll'){
      const steps = Math.round(dt / PHY.DT);
      for (let i = 0; i < steps && !sim.done; i++) sim.step();
      if (sim.hits > lastHits){ lastHits = sim.hits; sfx.play('hit'); }
      if (sim.done){ phase = 'show'; afterRoll(); }
    }
    // ピン
    const list = [...pinsNow].sort((a, b) => b.y - a.y);
    for (const p of list){
      if (p.up) drawUp(X(p.x), Y(p.y), p.n, sc, popScale(p));
      else drawDown(X(p.x), Y(p.y), p.n, p.ang, sc);
    }
    // 棒
    if (sim){ const s = sim.st; drawStick(X(s.x), Y(s.y), s.ang, sc, 0); }
    if (anim && anim.type === 'fly'){
      const p = Math.min(1, anim.t / .7), sy0 = cam.cy - cam.h / 2 - .3;
      const x = anim.land.x * p + 0 * (1 - p), y = sy0 + (anim.land.y - sy0) * p, hgt = Math.sin(p * Math.PI) * .25;
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(X(x), Y(y), PHY.H * sc, PHY.SR * sc, 0, 0, Math.PI * 2); ctx.fill();
      drawStick(X(x), Y(y) - hgt * sc, p * 9, sc * (1 + hgt * 1.2), 0);
    }
    // ねらい
    const t = now / 1000;
    if (phase === 'idle' && aim && state().turn === 0){
      const r = ringR(t);
      drawAim(X(aim.x), Y(aim.y), r * sc, '#ff6b6b', true);
    }
    if (cpuAim && (phase === 'think' || phase === 'cpuaim')) drawAim(X(cpuAim.x), Y(cpuAim.y), LEVELS[m.level].sigma * sc * 1.2, '#4d96ff', false);
    // ポップアップ
    if (popup){
      popup.t += dt;
      const a = popup.t < 1.6 ? 1 : Math.max(0, 1 - (popup.t - 1.6) / .5);
      ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const big = (s, y, size, col) => { ctx.font = `${size}px DotGothic16,monospace`; ctx.fillStyle = '#3b2a1a'; for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3], [3, 3]]) ctx.fillText(s, W / 2 + dx, y + dy); ctx.fillStyle = col; ctx.fillText(s, W / 2, y); };
      big(popup.main, H * .38 - Math.min(1, popup.t * 3) * 14, 52, '#ffcf3f');
      if (popup.sub) big(popup.sub, H * .38 + 46, 22, '#ffffff');
      ctx.globalAlpha = 1;
      if (popup.t > 2.1) popup = null;
    }
    function popScale(p){ return restandAnim && restandAnim.ns.has(p.n) ? Math.min(1, restandAnim.t / .3) : 1; }
    if (restandAnim){ restandAnim.t += dt; if (restandAnim.t > .35) restandAnim = null; }

    function drawUp(x, y, n, s, k){
      const r = PHY.R * 1.25 * s * k;
      if (r < 1) return;
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.arc(x + r * .25, y + r * .35, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3b2a1a'; ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ecc48e'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d29a5c'; ctx.beginPath(); ctx.arc(x, y, r, Math.PI * .1, Math.PI * .9); ctx.fill();
      ctx.fillStyle = '#3b2a1a'; ctx.font = `${Math.max(9, r * 1.15)}px DotGothic16,monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(n, x, y - r * .12);
    }
    function drawDown(x, y, n, ang, s){
      const len = .12 * s, w = .05 * s;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-ang);
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(2, -w / 2 + 3, len, w);
      ctx.fillStyle = '#3b2a1a'; ctx.fillRect(-2, -w / 2 - 2, len + 4, w + 4);
      ctx.fillStyle = '#d8ad74'; ctx.fillRect(0, -w / 2, len, w);
      ctx.fillStyle = '#9c6b3a'; ctx.fillRect(len - w * .5, -w / 2, w * .5, w);
      ctx.restore();
      ctx.fillStyle = '#3b2a1a'; ctx.font = `${Math.max(8, w * .7)}px DotGothic16,monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(n, x + Math.cos(ang) * len * .45, y - Math.sin(ang) * len * .45);
    }
    function drawStick(x, y, ang, s){
      const len = PHY.H * 2 * s, w = Math.max(4, .045 * s);
      ctx.save(); ctx.translate(x, y); ctx.rotate(-ang);
      ctx.fillStyle = '#3b2a1a'; ctx.fillRect(-len / 2 - 2, -w / 2 - 2, len + 4, w + 4);
      ctx.fillStyle = '#b77b3e'; ctx.fillRect(-len / 2, -w / 2, len, w);
      ctx.fillStyle = '#d7a364'; ctx.fillRect(-len / 2, -w / 2, len, w / 3);
      ctx.restore();
    }
    function drawAim(x, y, r, col, pulse){
      ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 5; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(x, y, Math.max(6, r), 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, Math.max(6, r), 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#3b2a1a'; ctx.fillRect(x - 10, y - 2, 20, 4); ctx.fillRect(x - 2, y - 10, 4, 20);
      ctx.fillStyle = col; ctx.fillRect(x - 8, y - 1, 16, 2); ctx.fillRect(x - 1, y - 8, 2, 16);
      void pulse;
    }
  }
  let restandAnim = null, anim0 = null, lastHits = 0;
  const RING = [.012, .2];
  const ringR = t => RING[0] + (RING[1] - RING[0]) * (.5 + .5 * Math.sin(t * Math.PI * 2 / 1.15));

  function playerThrow(){
    const st = state();
    if (st.turn !== 0 || phase !== 'idle' || !aim) return;
    sfx.ctx();
    const r = ringR(performance.now() / 1000), a = Math.random() * Math.PI * 2, k = Math.sqrt(Math.random()) * r;
    launch({x: aim.x + Math.cos(a) * k, y: aim.y + Math.sin(a) * k}, randIn(POWERS[power].s));
  }
  function launch(land, slide){
    phase = 'fly'; anim0 = {land, slide}; anim = {type: 'fly', t: 0, land};
    sfx.play('throw'); renderBoards();
  }
  function afterRoll(){
    const fallen = sim.fallen;
    const st = state(), t = st.turn;
    const inp = fallen.length === 0 ? {kind: 'miss'} : fallen.length === 1 ? {kind: 'one', pin: fallen[0]} : {kind: 'multi', count: fallen.length};
    const r = computeThrow(st, m.settings, t, inp);
    const sub = {bust: `オーバー！ ${m.settings.bust}点へ`, win: 'ぴったり 50！', out: '3回 ミス… しっかく', zero: '3回 ミス… 0点へ'}[r.ev] || (fallen.length > 1 ? `${fallen.length}本 たおれた` : fallen.length === 1 ? `${fallen[0]}ばん` : '');
    popup = {t: 0, main: r.pts ? `+${r.pts}` : 'ミス…', sub};
    sfx.play(r.ev === 'win' ? 'win' : r.ev === 'bust' || r.ev === 'out' || r.ev === 'zero' ? 'bust' : r.pts ? 'score' : 'miss');
    setTimeout(() => {
      const leg = m.legs[li()];
      leg.throws.push({t, p: null, kind: inp.kind, pin: inp.kind === 'one' ? inp.pin : null, count: inp.kind === 'multi' ? inp.count : inp.kind === 'one' ? 1 : 0,
        pts: r.pts, before: r.before, after: r.after, missAfter: r.miss, ev: r.ev, ts: Date.now()});
      restandAnim = {t: 0, ns: new Set(fallen)};
      m.pins = restand(sim.pins);
      sim = null; phase = 'idle'; aim = null;
      if (r.ev === 'win' || r.ev === 'out'){
        leg.winner = r.ev === 'win' ? t : 1 - t;
        save(); renderBoards(); legEnd(leg.winner);
        return;
      }
      save(); renderBoards(); nextTurn();
    }, 1700);
  }
  function nextTurn(){
    const st = state();
    if (st.turn === 1){
      phase = 'think'; renderBoards();
      setTimeout(() => {
        const plan = cpuPlan(m, state(), m.pins, m.level);
        cpuAim = plan.c;
        phase = 'cpuaim'; renderBoards();
        setTimeout(() => {
          const Lv = LEVELS[m.level];
          cpuAim = null;
          launch({x: plan.c.x + gauss() * Lv.sigma, y: plan.c.y + gauss() * Lv.sigma}, randIn(plan.pw.s));
        }, 800);
      }, 700);
    }
  }
  function legEnd(w){
    const wins = legWins(m), over = wins[w] >= legsToWin(m);
    confetti(w);
    const o = el('div', {class: 'overlay'}, el('div', {class: 'box', style: teamStyle(w)},
      el('div', {class: 'bigwin'}, w === 0 ? 'WIN!' : 'LOSE…'),
      el('div', {style: 'font-size:20px;color:var(--dark)'}, w === 0 ? 'あなたの かち！' : `${teamName(m, 1)}の かち`),
      m.settings.legs > 1 ? el('p', {style: 'font-size:18px'}, `${wins[0]} - ${wins[1]}`) : null,
      el('div', {class: 'row', style: 'margin-top:12px'},
        over ? el('button', {class: 'btn gold', onclick: () => { o.remove(); finish(w); }}, 'けっかへ')
          : el('button', {class: 'btn gold', onclick: () => {
              o.remove();
              m.legs.push({first: 1 - m.legs[m.legs.length - 1].first, throws: [], winner: null});
              m.pins = formation(); save(); renderBoards(); nextTurn();
            }}, 'つぎの セットへ'))));
    document.body.append(o);
  }
  function finish(w){
    m.done = true; m.winner = w; m.endedAt = Date.now();
    delete m.pins;
    db.records = db.records.filter(r => r.id !== m.id);
    db.records.push(m); db.cpuCurrent = null; save();
    go('#/result/' + m.id);
  }
  function menu(){
    const o = el('div', {class: 'overlay', onclick: e => { if (e.target === o) o.remove(); }}, el('div', {class: 'box'},
      el('h2', {}, 'メニュー'),
      el('div', {class: 'menu', style: 'margin-top:0'},
        el('button', {class: 'btn', onclick: () => { o.remove(); showRules(); }}, 'ルールを みる'),
        el('button', {class: 'btn', onclick: () => { o.remove(); go('#/'); }}, 'ちゅうだん（あとで つづきから）'),
        el('button', {class: 'btn red', onclick: () => { if (!confirm('この しあいを やめますか？')) return; db.cpuCurrent = null; save(); o.remove(); go('#/'); }}, 'しあいを やめる'),
        el('button', {class: 'btn ghost', onclick: () => o.remove()}, 'とじる'))));
    document.body.append(o);
  }
  // ねらいを きめる（タップ・ドラッグ）
  const toWorld = e => {
    const r = cv.getBoundingClientRect(), W = r.width, H = r.height, sc = Math.min(W / cam.w, H / cam.h);
    return {x: cam.cx + (e.clientX - r.left - W / 2) / sc, y: cam.cy - (e.clientY - r.top - H / 2) / sc};
  };
  let down = false;
  cv.addEventListener('pointerdown', e => { if (state().turn !== 0 || phase !== 'idle' || !cam) return; down = true; cv.setPointerCapture(e.pointerId); aim = toWorld(e); renderBoards(); });
  cv.addEventListener('pointermove', e => { if (down){ aim = toWorld(e); } });
  cv.addEventListener('pointerup', () => down = false);
  renderBoards();
  raf = requestAnimationFrame(frame);
  const cl = m.legs[li()];
  if (cl.winner != null) legEnd(cl.winner); else nextTurn();
}
function fitCanvas2(cv){
  const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (cv.width !== W || cv.height !== H){ cv.width = W; cv.height = H; }
  return {w, h, dpr};
}
