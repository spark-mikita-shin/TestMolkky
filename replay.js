'use strict';
/* =========================================================
   ドットアニメの リプレイ
   ・きろくから 1投ずつ 再現（ピンの たおれかたは 雰囲気）
   ・256×144 の ドット絵を 5倍に 拡大して 表示
   ・そのまま 動画（MP4／WebM）として 保存できる
   ========================================================= */
const LW = 256, LH = 144, SC = 5, DW = LW * SC, DH = LH * SC;
const PIN_POS = (() => {
  // モルックの はじめの ならび（手前が左）
  const cols = [[1, 2], [3, 10, 4], [5, 11, 12, 6], [7, 9, 8]];
  const p = {};
  cols.forEach((col, ci) => col.forEach((n, ri) => { p[n] = {x: 176 + ci * 13, y: 96 + (ri - (col.length - 1) / 2) * 11}; }));
  return p;
})();
const PERSON = [
  '..hhhh..',
  '.hhhhhh.',
  '.hsssss.',
  '.ssesse.',
  '..ssss..',
  '.cccccc.',
  '.cccccc.',
  '.cccccc.',
  '.cccccc.',
  '.pp..pp.',
  '.pp..pp.',
  '.kk..kk.',
];
const HAIR = ['#4a2f1c', '#1f1a17', '#b5651d', '#e0b040', '#6b3b8f'];
function rng(seed){ let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

function buildScript(m){
  const ev = [], cues = [];
  let t = 0;
  const add = (type, dur, data) => { ev.push({type, start: t, dur, ...data}); t += dur; };
  add('intro', 3.2, {});
  cues.push({t: .2, s: 'ding'});
  const pidx = [0, 0];
  m.legs.forEach((leg, li) => {
    if (m.legs.length > 1){ cues.push({t, s: 'ding'}); add('legTitle', 2.2, {li}); }
    const score = [0, 0], miss = [0, 0];
    let prevThrower = null;
    leg.throws.forEach((th, k) => {
      const dur = th.ev === 'win' ? 2.9 : 2.3;
      const base = t;
      cues.push({t: base + .38, s: 'throw'});
      cues.push({t: base + 1.05, s: th.pts ? 'hit' : 'miss'});
      cues.push({t: base + 1.4, s: th.ev === 'bust' ? 'bust' : th.ev === 'win' ? 'win' : th.ev === 'out' || th.ev === 'zero' ? 'bust' : th.pts ? 'score' : null});
      // たおれる ピンを きめる
      const r = rng(hash(m.id) + li * 997 + k * 31);
      let knocked = [];
      if (th.kind === 'one') knocked = [th.pin];
      else if (th.kind === 'multi'){
        const seed = 1 + Math.floor(r() * 12);
        knocked = Object.keys(PIN_POS).map(Number).sort((a, b) => {
          const pa = PIN_POS[a], pb = PIN_POS[b], ps = PIN_POS[seed];
          return Math.hypot(pa.x - ps.x, pa.y - ps.y) + r() * 6 - (Math.hypot(pb.x - ps.x, pb.y - ps.y) + r() * 6);
        }).slice(0, th.count);
      }
      const missTarget = {x: r() < .5 ? 150 + r() * 15 : 232 + r() * 14, y: 92 + (r() - .5) * 34};
      add('throw', dur, {li, k, th, knocked, missTarget, r1: r(), score: [...score], miss: [...miss], p: [...pidx], prevThrower});
      score[th.t] = th.after; miss[th.t] = th.missAfter; pidx[th.t]++;
      prevThrower = th.t;
    });
    if (leg.winner != null){ cues.push({t: t + .1, s: 'fanfare'}); add('legEnd', 3.2, {li, w: leg.winner, score: [...score], miss: [...miss], p: [...pidx]}); }
  });
  cues.push({t: t + .2, s: 'fanfare2'});
  add('final', 5, {});
  return {ev, cues: cues.filter(c => c.s), total: t};
}

/* ===== 効果音（ピコピコ） ===== */
function makeSfx(){
  let ac = null, dest = null, rec = null, on = true;
  const ensure = () => { if (!ac){ ac = new (window.AudioContext || window.webkitAudioContext)(); dest = ac.createGain(); dest.gain.value = .25; dest.connect(ac.destination); } if (ac.state === 'suspended') ac.resume(); return ac; };
  const tone = (type, f0, f1, t0, d, vol = 1) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + d);
    g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
    o.connect(g); g.connect(dest); if (rec) g.connect(rec); o.start(t0); o.stop(t0 + d + .02);
  };
  const noise = (t0, d, vol) => {
    const b = ac.createBuffer(1, Math.floor(ac.sampleRate * d), ac.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = vol;
    s.connect(g); g.connect(dest); if (rec) g.connect(rec); s.start(t0);
  };
  return {
    get on(){ return on; }, set on(v){ on = v; },
    ctx: () => ensure(),
    recordTo(node){ if (node){ ensure(); rec = ac.createGain(); rec.gain.value = .3; rec.connect(node); } else rec = null; },
    play(s){
      if (!on && !rec) return;
      ensure(); const t = ac.currentTime + .01;
      dest.gain.value = on ? .25 : 0;   // 音OFFでも 録画には 入れる
      switch (s){
        case 'throw': tone('square', 300, 900, t, .15, .5); break;
        case 'hit': noise(t, .12, .6); tone('square', 180, 90, t, .12, .6); break;
        case 'miss': tone('triangle', 400, 200, t, .2, .4); break;
        case 'score': tone('square', 880, 0, t, .08, .45); tone('square', 1320, 0, t + .09, .12, .45); break;
        case 'bust': tone('square', 600, 0, t, .1, .4); tone('square', 450, 0, t + .12, .1, .4); tone('square', 300, 0, t + .24, .2, .4); break;
        case 'win': [784, 988, 1175, 1568].forEach((f, i) => tone('square', f, 0, t + i * .1, .14, .45)); break;
        case 'ding': tone('triangle', 1046, 0, t, .3, .5); break;
        case 'fanfare': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone('square', f, 0, t + i * .13, i === 5 ? .45 : .12, .45)); break;
        case 'fanfare2': [392, 523, 659, 784, 659, 784, 1046].forEach((f, i) => tone('square', f, 0, t + i * .16, i === 6 ? .6 : .14, .45)); break;
      }
    },
    close(){ if (ac) ac.close().catch(() => {}); ac = null; },
  };
}

function createReplay(m, canvas){
  const S = buildScript(m);
  const L = document.createElement('canvas'); L.width = LW; L.height = LH;
  const l = L.getContext('2d');
  canvas.width = DW; canvas.height = DH;
  const d = canvas.getContext('2d');
  const names = [0, 1].map(i => teamName(m, i));
  const COL = [['#ff6b6b', '#c94343'], ['#4d96ff', '#2f68c0']];
  const sfx = makeSfx();
  let t = 0, playing = false, speed = 1, raf = 0, last = 0, onTick = null, onEnd = null;

  // ピンの ドット絵
  const pinSprite = (() => {
    const c = document.createElement('canvas'); c.width = 6; c.height = 11;
    const g = c.getContext('2d');
    g.fillStyle = '#3b2a1a'; g.fillRect(0, 1, 6, 10);
    g.fillStyle = '#ecc48e'; g.fillRect(1, 2, 4, 8);
    g.fillStyle = '#f6dbb0'; g.fillRect(1, 2, 1, 8);
    g.fillStyle = '#9c6b3a'; g.fillRect(1, 1, 4, 1); g.fillRect(3, 0, 3, 1);
    g.fillStyle = '#3b2a1a'; g.fillRect(2, 0, 1, 1);
    g.fillStyle = '#fff8e7'; g.fillRect(1, 3, 4, 3);
    return c;
  })();
  const stickSprite = (() => {
    const c = document.createElement('canvas'); c.width = 3; c.height = 10;
    const g = c.getContext('2d');
    g.fillStyle = '#3b2a1a'; g.fillRect(0, 0, 3, 10);
    g.fillStyle = '#d7a364'; g.fillRect(1, 1, 1, 8);
    return c;
  })();
  const spriteCache = new Map();
  function person(team, pname){
    const key = team + '|' + pname;
    if (spriteCache.has(key)) return spriteCache.get(key);
    const c = document.createElement('canvas'); c.width = 8; c.height = 12;
    const g = c.getContext('2d');
    const pal = {h: HAIR[hash(pname || names[team]) % HAIR.length], s: '#f3c7a0', e: '#3b2a1a', c: COL[team][0], p: '#3b4a6b', k: '#3b2a1a'};
    PERSON.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]){ g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } }));
    spriteCache.set(key, c);
    return c;
  }
  const pname = (team, p) => { const mem = m.teams[team].members; return mem.length ? mem[p % mem.length] : ''; };

  function drawBG(time){
    // そら
    const bands = ['#8fd3ff', '#a6ddff', '#bfe7ff', '#d6f0ff'];
    bands.forEach((c, i) => { l.fillStyle = c; l.fillRect(0, i * 10, LW, 10); });
    l.fillStyle = '#e6f6ff'; l.fillRect(0, 40, LW, 8);
    // くも
    l.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++){
      const x = ((i * 83 + time * (3 + i)) % (LW + 40)) - 30, y = 8 + i * 7;
      l.fillRect(x, y, 18, 4); l.fillRect(x + 4, y - 3, 9, 3); l.fillRect(x + 12, y - 2, 5, 2);
    }
    // 木
    l.fillStyle = '#3e8e4e';
    for (let x = -6; x < LW; x += 14){ const h = 6 + (x * 7 % 5); l.fillRect(x, 48 - h, 12, h); l.fillRect(x + 2, 46 - h, 8, 2); }
    l.fillStyle = '#2f7540'; l.fillRect(0, 47, LW, 2);
    // しばふ
    for (let y = 49; y < LH; y += 4){ l.fillStyle = (y >> 2) % 2 ? '#7fcf6b' : '#76c662'; l.fillRect(0, y, LW, 4); }
    l.fillStyle = '#8fdb7a';
    for (let i = 0; i < 40; i++){ const x = (i * 53) % LW, y = 52 + (i * 37) % 88; l.fillRect(x, y, 1, 2); l.fillRect(x + 2, y + 1, 1, 1); }
    // なげる線
    l.fillStyle = '#ffffff';
    for (let y = 70; y < 124; y += 6) l.fillRect(50, y, 2, 3);
  }
  function drawPin(x, y, fall, dir){
    l.save();
    l.translate(Math.round(x), Math.round(y));
    l.rotate(fall * Math.PI / 2 * dir);
    l.drawImage(pinSprite, -3, -11);
    l.restore();
  }
  function drawPerson(team, p, x, y, pose, jump){
    const c = person(team, pname(team, p));
    const yy = Math.round(y - 12 - (jump || 0)), xx = Math.round(x);
    l.drawImage(c, xx, yy);
    // うで
    l.fillStyle = '#f3c7a0';
    if (pose === 'wind'){ l.fillRect(xx - 1, yy + 3, 1, 3); l.fillRect(xx, yy + 5, 1, 1); }
    else if (pose === 'throw'){ l.fillRect(xx + 8, yy + 5, 2, 1); l.fillRect(xx + 10, yy + 4, 1, 1); }
    else if (pose === 'yay'){ l.fillRect(xx, yy + 1, 1, 4); l.fillRect(xx + 7, yy + 1, 1, 4); }
    else { l.fillRect(xx, yy + 6, 1, 3); l.fillRect(xx + 7, yy + 6, 1, 3); }
  }
  function spots(thrower){
    // なげる人は 線の前、もう1人は うしろで まつ
    return thrower === 0 ? [[38, 112], [16, 100]] : [[16, 100], [38, 112]];
  }

  /* ===== 高解像度の 文字 ===== */
  const F = 'DotGothic16, monospace';
  function txt(s, x, y, size, color, align = 'center', outline = '#3b2a1a'){
    d.font = `${size}px ${F}`; d.textAlign = align; d.textBaseline = 'middle';
    if (outline){ d.fillStyle = outline; for (const [ox, oy] of [[-3, 0], [3, 0], [0, -3], [0, 3], [3, 3], [-3, 3], [3, -3], [-3, -3], [5, 5]]) d.fillText(s, x + ox, y + oy); }
    d.fillStyle = color; d.fillText(s, x, y);
  }
  function panel(x, y, w, h, fill){
    d.fillStyle = '#3b2a1a'; d.fillRect(x + 6, y + 6, w, h);
    d.fillRect(x - 4, y - 4, w + 8, h + 8);
    d.fillStyle = fill; d.fillRect(x, y, w, h);
  }
  function scoreboard(score, miss, p, active, flash){
    for (const i of [0, 1]){
      const x = i === 0 ? 30 : DW - 30 - 400, y = 24;
      panel(x, y, 400, 118, active === i ? '#fff8e7' : '#efe2c4');
      d.fillStyle = COL[i][0]; d.fillRect(x, y, 400, 14);
      const nm = names[i].length > 9 ? names[i].slice(0, 9) + '…' : names[i];
      txt(nm, x + 20, y + 40, 30, COL[i][1], 'left', null);
      const pn = pname(i, p[i]);
      if (pn) txt(`つぎ：${pn.length > 6 ? pn.slice(0, 6) + '…' : pn}`, x + 20, y + 74, 22, '#8a7258', 'left', null);
      txt(String(score[i]), x + 330, y + 68, flash === i ? 84 : 72, flash === i ? COL[i][0] : '#3b2a1a', 'center', flash === i ? '#3b2a1a' : null);
      for (let k = 0; k < (m.settings.missLimit || 3); k++){
        const bx = x + 20 + k * 30, by = y + 102;
        d.fillStyle = '#3b2a1a'; d.fillRect(bx, by - 6, 22, 14);
        d.fillStyle = k < miss[i] ? '#3b2a1a' : '#fff'; d.fillRect(bx + 3, by - 3, 16, 8);
        if (k < miss[i]){ d.fillStyle = '#ff6b6b'; d.fillRect(bx + 8, by - 3, 6, 8); }
      }
    }
  }
  function confetti(time, seed, n = 70){
    const r = rng(seed);
    for (let i = 0; i < n; i++){
      const x0 = r() * LW, sp = 18 + r() * 30, ph = r() * 3, col = ['#ffcf3f', '#ff6b6b', '#4d96ff', '#58c26a', '#ffffff', '#ff9ad5'][i % 6];
      const y = ((time * sp + r() * LH) % (LH + 10)) - 10, x = x0 + Math.sin(time * 3 + ph) * 4;
      l.fillStyle = col; l.fillRect(Math.round(x), Math.round(y), 2, 2);
    }
  }
  function firework(time, seed){
    const r = rng(seed);
    for (let k = 0; k < 4; k++){
      const tt = (time - k * .7) % 2.8;
      if (tt < 0) continue;
      const cx = 40 + r() * 176, cy = 20 + r() * 40, col = ['#ffcf3f', '#ff6b6b', '#4d96ff', '#ff9ad5'][k];
      const rad = Math.min(1, tt / .8) * 22, a = tt < 1.6 ? 1 : Math.max(0, 1 - (tt - 1.6) / .8);
      l.globalAlpha = a; l.fillStyle = col;
      for (let i = 0; i < 16; i++){ const an = i / 16 * Math.PI * 2; l.fillRect(Math.round(cx + Math.cos(an) * rad), Math.round(cy + Math.sin(an) * rad + tt * 4), 2, 2); }
      l.globalAlpha = 1;
    }
  }
  const ease = p => p < 0 ? 0 : p > 1 ? 1 : p * p * (3 - 2 * p);

  function render(time){
    const e = S.ev.find(x => time >= x.start && time < x.start + x.dur) || S.ev[S.ev.length - 1];
    const lt = Math.min(e.dur, time - e.start);
    drawBG(time);
    let score = [0, 0], miss = [0, 0], p = [0, 0], active = null, flash = null;
    const lastLeg = [...S.ev].reverse().find(x => x.start <= time && (x.type === 'legEnd'));
    const pinsDown = {};
    let thrower = e.th ? e.th.t : (e.type === 'legEnd' ? e.w : 0);
    let pose = ['idle', 'idle'], jump = [0, 0];

    if (e.type === 'throw'){
      const th = e.th;
      score = [...e.score]; miss = [...e.miss]; p = [...e.p]; active = th.t;
      if (lt > 1.35){ score[th.t] = th.after; miss[th.t] = th.missAfter; if (lt < 1.9 && th.pts) flash = th.t; }
      pose[th.t] = lt < .38 ? 'wind' : lt < .7 ? 'throw' : 'idle';
      const impact = 1.05;
      for (const n of e.knocked){
        const pp = PIN_POS[n];
        const dly = Math.hypot(pp.x - PIN_POS[e.knocked[0]].x, pp.y - PIN_POS[e.knocked[0]].y) / 120;
        pinsDown[n] = ease((lt - impact - dly) / .28);
      }
      if (lt > 1.6 && th.ev === 'win') jump[th.t] = Math.abs(Math.sin((lt - 1.6) * 9)) * 6, pose[th.t] = 'yay';
    } else if (e.type === 'legEnd'){
      score = e.score; miss = e.miss; p = e.p; pose[e.w] = 'yay'; jump[e.w] = Math.abs(Math.sin(lt * 9)) * 7;
    } else if (lastLeg && e.type === 'final'){
      score = lastLeg.score; miss = lastLeg.miss; p = lastLeg.p;
    }
    // ひと（なげる番が かわる時は すこし あるく）
    const sp = spots(thrower);
    let prev = e.type === 'throw' && e.prevThrower != null ? spots(e.prevThrower) : sp;
    const walk = e.type === 'throw' ? ease(lt / .35) : 1;
    const order = [0, 1].sort((a, b) => sp[a][1] - sp[b][1]);
    // ピン
    const pinList = Object.keys(PIN_POS).map(Number).sort((a, b) => PIN_POS[a].y - PIN_POS[b].y);
    for (const n of pinList){
      const pp = PIN_POS[n], f = pinsDown[n] || 0;
      drawPin(pp.x + f * 5, pp.y + f * 2, f, 1);
    }
    for (const i of order){
      const x = prev[i][0] + (sp[i][0] - prev[i][0]) * walk, y = prev[i][1] + (sp[i][1] - prev[i][1]) * walk;
      drawPerson(i, p[i], x, y, pose[i], jump[i]);
    }
    // モルック棒
    if (e.type === 'throw' && lt > .38 && lt < 1.35){
      const th = e.th, pq = Math.min(1, (lt - .38) / .67);
      const hx = sp[th.t][0] + 10, hy = sp[th.t][1] - 9;
      let tx, ty;
      if (e.knocked.length){ tx = e.knocked.reduce((s, n) => s + PIN_POS[n].x, 0) / e.knocked.length - 3; ty = e.knocked.reduce((s, n) => s + PIN_POS[n].y, 0) / e.knocked.length - 5; }
      else { tx = e.missTarget.x; ty = e.missTarget.y; }
      let x = hx + (tx - hx) * pq, y = hy + (ty - hy) * pq - 34 * 4 * pq * (1 - pq);
      if (lt > 1.05){ const q = (lt - 1.05) / .3; x = tx + q * 6; y = ty + q * 3; }
      l.save(); l.translate(Math.round(x), Math.round(y)); l.rotate(pq * Math.PI * 5); l.drawImage(stickSprite, -1, -5); l.restore();
      if (lt > 1.05 && e.knocked.length){
        const r = rng(e.k * 13 + 1), q = (lt - 1.05) / .3;
        l.fillStyle = '#f5f0dc';
        for (let i = 0; i < 8; i++){ const a = r() * Math.PI * 2, s = 4 + r() * 8; l.fillRect(Math.round(tx + Math.cos(a) * s * q), Math.round(ty + 6 + Math.sin(a) * s * q * .5), 1, 1); }
      }
    }
    if (e.type === 'legEnd') confetti(lt, e.li + 5);
    if (e.type === 'final'){ firework(lt, 9); confetti(lt, 3, 40); }

    // 拡大して うつす
    d.imageSmoothingEnabled = false;
    d.drawImage(L, 0, 0, DW, DH);
    // 立っている ピンの 数字
    if (e.type !== 'intro' && e.type !== 'final' && e.type !== 'legTitle'){
      for (const n of pinList){
        if (pinsDown[n] > 0) continue;
        const pp = PIN_POS[n];
        d.font = `${n >= 10 ? 15 : 18}px ${F}`; d.textAlign = 'center'; d.textBaseline = 'middle'; d.fillStyle = '#3b2a1a';
        d.fillText(String(n), (pp.x) * SC, (pp.y - 6.5) * SC);
      }
    }

    // 文字
    if (e.type === 'intro'){
      d.fillStyle = 'rgba(59,42,26,.35)'; d.fillRect(0, 0, DW, DH);
      txt('MÖLKKY REPLAY', DW / 2, 170, 76, '#ffcf3f');
      txt(fmtDate(m.startedAt) + (m.place ? '　' + m.place : ''), DW / 2, 262, 30, '#ffffff');
      txt(names[0], DW / 2 - 250, 400, 52, '#ff6b6b');
      txt('VS', DW / 2, 400, 52, '#ffffff');
      txt(names[1], DW / 2 + 250, 400, 52, '#4d96ff');
      txt(m.settings.legs > 1 ? `${m.settings.legs}セット マッチ` : '50てん ぴったりで かち！', DW / 2, 500, 30, '#ffffff');
    } else if (e.type === 'legTitle'){
      d.fillStyle = 'rgba(59,42,26,.35)'; d.fillRect(0, 0, DW, DH);
      txt(`SET ${e.li + 1}`, DW / 2, DH / 2 - 20, 110, '#ffcf3f');
    } else if (e.type === 'final'){
      d.fillStyle = 'rgba(59,42,26,.4)'; d.fillRect(0, 0, DW, DH);
      const w = m.winner;
      txt('ゆうしょう', DW / 2, 190, 60, '#ffffff');
      if (w != null) txt(names[w], DW / 2, 300, 96, COL[w][0]);
      const wins = legWins(m);
      txt(m.settings.legs > 1 ? `${wins[0]} - ${wins[1]}` : (lastLeg ? `${lastLeg.score[0]} - ${lastLeg.score[1]}` : ''), DW / 2, 430, 64, '#ffcf3f');
      if (lt > 2.5) txt('おつかれさま！', DW / 2, 560, 40, '#ffffff');
    } else {
      scoreboard(score, miss, p, active, flash);
      if (e.type === 'throw'){
        const th = e.th;
        const pn = th.p != null ? m.teams[th.t].members[th.p] : null;
        if (lt < 1.0){
          panel(DW / 2 - 260, DH - 110, 520, 70, '#fff8e7');
          txt(`${pn || names[th.t]} の なげる ばん`, DW / 2, DH - 75, 32, COL[th.t][1], 'center', null);
        }
        if (lt > 1.15){
          const up = Math.min(1, (lt - 1.15) / .3) * 30;
          const bx = (e.knocked.length ? PIN_POS[e.knocked[0]].x : e.missTarget.x) * SC, by = 300 - up;
          if (th.pts) txt(`+${th.pts}`, Math.min(DW - 90, bx), by, 72, '#ffcf3f');
          else txt('ミス…', Math.min(DW - 120, bx), by, 52, '#ffffff');
          const evText = {bust: `オーバー！ ${m.settings.bust}てんへ`, win: 'ぴったり 50！', out: '3かい ミス… しっかく', zero: '3かい ミス… 0てんへ'}[th.ev];
          if (evText && lt > 1.4) txt(evText, DW / 2, DH - 80, 58, th.ev === 'win' ? '#ffcf3f' : '#ff9a9a');
        }
      }
      if (e.type === 'legEnd'){
        txt('WIN!', DW / 2, DH / 2 - 10, 120, '#ffcf3f');
        txt(names[e.w], DW / 2, DH / 2 + 100, 52, COL[e.w][0]);
      }
    }
  }

  function loop(now){
    raf = requestAnimationFrame(loop);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (playing){
      const prevT = t;
      t = Math.min(S.total, t + dt * speed);
      for (const c of S.cues) if (c.t > prevT && c.t <= t) sfx.play(c.s);
      if (t >= S.total){ playing = false; onEnd && onEnd(); }
    }
    render(t);
    onTick && onTick(t, S.total, playing);
  }
  last = performance.now();
  raf = requestAnimationFrame(loop);
  return {
    total: S.total,
    get t(){ return t; }, set t(v){ t = Math.max(0, Math.min(S.total, v)); },
    get playing(){ return playing; },
    play(){ sfx.ctx(); if (t >= S.total) t = 0; playing = true; },
    pause(){ playing = false; },
    set speed(v){ speed = v; }, get speed(){ return speed; },
    set onTick(f){ onTick = f; }, set onEnd(f){ onEnd = f; },
    sfx,
    destroy(){ cancelAnimationFrame(raf); sfx.close(); },
  };
}

/* ===== リプレイ画面 ===== */
const VIDEO_MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const pickMime = () => { if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null; for (const x of VIDEO_MIMES){ try{ if (MediaRecorder.isTypeSupported(x)) return x; }catch(e){} } return null; };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

async function showReplay(id){
  const m = db.records.find(r => r.id === id);
  if (!m) return go('#/records');
  try{ await document.fonts.load('30px DotGothic16'); }catch(e){}
  const cv = el('canvas', {class: 'rp-cv'});
  const playB = el('button', {class: 'btn gold'}, '▶');
  const seek = el('input', {type: 'range', min: '0', max: '1000', value: '0'});
  const time = el('span', {class: 'rp-time'}, '0:00');
  const speeds = [1, 2, 4];
  const spB = el('button', {class: 'btn small'}, 'x1');
  const sndB = el('button', {class: 'btn small'}, 'おと ON');
  const saveBox = el('div', {class: 'box'});
  view(
    el('div', {class: 'g-head'}, el('button', {class: 'btn small', onclick: () => history.length > 1 ? history.back() : go('#/records')}, '‹ もどる'), el('span', {}, 'リプレイ'), el('span')),
    el('div', {class: 'rp-wrap', style: 'margin-top:10px'}, cv),
    el('div', {class: 'rp-ctrl'}, playB, seek, time),
    el('div', {class: 'rp-ctrl'}, spB, sndB, el('button', {class: 'btn small', onclick: () => { R.t = 0; R.play(); }}, 'はじめから')),
    saveBox);
  const R = createReplay(m, cv);
  stopView = () => { R.destroy(); recCancel = true; };
  let dragging = false, recCancel = false;
  playB.onclick = () => { R.playing ? R.pause() : R.play(); };
  seek.addEventListener('input', () => { dragging = true; R.t = seek.value / 1000 * R.total; });
  seek.addEventListener('change', () => dragging = false);
  spB.onclick = () => { R.speed = speeds[(speeds.indexOf(R.speed) + 1) % speeds.length]; spB.textContent = 'x' + R.speed; };
  sndB.onclick = () => { R.sfx.on = !R.sfx.on; sndB.textContent = R.sfx.on ? 'おと ON' : 'おと OFF'; };
  R.onTick = (t, total, playing) => {
    playB.textContent = playing ? '❚❚' : '▶';
    if (!dragging) seek.value = Math.round(t / total * 1000);
    time.textContent = `${clock(t)} / ${clock(total)}`;
  };
  // 動画として 保存
  const mime = pickMime();
  const drawSave = () => saveBox.replaceChildren(
    el('h2', {}, 'どうがで ほぞん'),
    mime ? el('p', {class: 'note', style: 'margin-top:0'}, `${mime.startsWith('video/mp4') ? 'MP4' : 'WebM'}で ほぞんします。いまの はやさ（x${R.speed}）で さいせいしながら ろくがするので、がめんを ひらいたまま まってね。`)
      : el('p', {class: 'note'}, 'この スマホでは どうがを つくれません。'),
    el('button', {class: 'btn green', disabled: !mime, onclick: record}, 'どうがを つくる'));
  drawSave();
  async function record(){
    const A = R.sfx.ctx();
    const dest = A.createMediaStreamDestination();
    R.sfx.recordTo(dest);
    const vs = cv.captureStream(30);
    const stream = new MediaStream([...vs.getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, {mimeType: mime, videoBitsPerSecond: 4000000});
    const chunks = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const bar = el('i');
    saveBox.replaceChildren(el('h2', {}, 'どうがを つくっています…'), el('div', {class: 'vbar'}, bar),
      el('button', {class: 'btn small', style: 'margin-top:10px', onclick: () => { recCancel = true; R.pause(); }}, 'やめる'));
    recCancel = false;
    R.t = 0; R.play();
    rec.start(1000);
    await new Promise(res => {
      const iv = setInterval(() => {
        bar.style.width = `${R.t / R.total * 100}%`;
        if (!R.playing || recCancel){ clearInterval(iv); res(); }
      }, 200);
    });
    await new Promise(r => { rec.onstop = r; rec.stop(); });
    vs.getTracks().forEach(tk => tk.stop());
    R.sfx.recordTo(null);
    if (recCancel){ drawSave(); return; }
    const blob = new Blob(chunks, {type: mime.split(';')[0]});
    const ext = blob.type === 'video/mp4' ? 'mp4' : 'webm';
    const name = `molkky-${new Date(m.startedAt).toISOString().slice(0, 10)}.${ext}`;
    const url = URL.createObjectURL(blob);
    const file = new File([blob], name, {type: blob.type});
    const canShare = !!(navigator.canShare && navigator.canShare({files: [file]}));
    saveBox.replaceChildren(el('h2', {}, 'どうが できたよ！'),
      el('video', {class: 'vprev', src: url, controls: true, playsinline: true}),
      el('div', {class: 'row', style: 'margin-top:10px'},
        el('a', {class: 'btn gold', href: url, download: name, style: 'text-decoration:none'}, 'スマホに ほぞん'),
        canShare ? el('button', {class: 'btn', onclick: () => navigator.share({files: [file]}).catch(() => {})}, 'きょうゆう') : null),
      el('p', {class: 'note'}, 'iPhone は「きょうゆう」→「ビデオを保存」で しゃしんアプリに はいります。'));
  }
  R.play();
}
