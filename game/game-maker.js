/* Self-contained, local game generation. A recipe (from the local AI designer, or from
   keyword reading when the AI is unavailable) decides the world, cast, hazards, layout and
   music. The runtime only uses plain level data, so exported games play offline anywhere. */
import {localRecipe, normalizeRecipe} from './recipe.js';

const DEFAULT_WORDS = ['a fox', 'a moon forest', 'grumpy robots', 'fallen stars', 'bright and adventurous'];
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function mix(a, b, t) { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); }

const PHYSICS = {normal: {g: .48, jump: 10.8, fall: 13, slide: false}, low: {g: .3, jump: 9.2, fall: 9, slide: false}, floaty: {g: .24, jump: 8.2, fall: 4.6, slide: false}, slippery: {g: .48, jump: 10.8, fall: 13, slide: true}};
const LAYOUTS = {meadow: {gap: .08, step: 22, plat: .35, len: [320, 560]}, hills: {gap: .18, step: 46, plat: .45, len: [220, 420]}, pits: {gap: .42, step: 28, plat: .4, len: [180, 340]}, islands: {gap: .5, step: 20, plat: .5, len: [170, 300]}, climb: {gap: .2, step: 58, plat: .65, len: [200, 360]}};
const GROUND_TOP = {grass: '#7cc95a', snow: '#ffffff', sand: '#f2d28a', stone: '#b4b4bb', metal: '#c3ccd6', candy: '#ff9ec7', ice: '#c6eef8', rock: '#9a8f9c', cloud: '#ffffff', dirt: '#97704a', coral: '#ff9a7a'};
const SCALES = {major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], pentatonic: [0, 2, 4, 7, 9], blues: [0, 3, 5, 6, 7, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mystery: [0, 2, 3, 5, 7, 8, 11]};

/** Builds a complete, playable level. Same words + seed + recipe always give the same game. */
export function generateGame(words, seed, recipe = null) {
  const clean = DEFAULT_WORDS.map((d, i) => String(words?.[i] || d).trim().slice(0, 80) || d);
  const r = normalizeRecipe(recipe, localRecipe(clean));
  let state = (seed >>> 0) ^ hash(clean.join('|') + JSON.stringify(r));
  const rand = () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const between = (a, b) => a + rand() * (b - a);
  const L = LAYOUTS[r.layout], diff = r.difficulty;
  const target = Math.round(4300 + rand() * 1200 + diff * 300);
  const solids = [], platforms = [], pits = [], coins = [], enemies = [];
  let x = 0, y = 380;
  solids.push({x: 0, y, w: 560, h: 450 - y}); x = 560;
  let climbDir = -1;
  while (x < target - 600) {
    const prevY = y;
    if (rand() < L.gap + diff * .03) {
      if (r.layout === 'islands' || (r.layout === 'pits' && rand() < .35)) {
        // Wide hazard crossed on floating stepping stones; moving ones share one phase so spacing stays jumpable.
        const n = 1 + Math.floor(rand() * 2), gapW = 80 + n * 144;
        const nextY = clamp(y + Math.round(between(-38, 38)), 290, 395), stoneY = Math.min(y, nextY) - 20;
        const moving = rand() < .6, phase = rand() * 6.28;
        for (let i = 0; i < n; i++) platforms.push({x: x + 80 + i * 144, y: stoneY, w: 64, h: 14, base: x + 80 + i * 144, move: moving ? 26 : 0, speed: .9, phase});
        for (let i = 0; i < n; i++) coins.push({x: x + 112 + i * 144, y: stoneY - 24});
        pits.push({x, w: gapW}); x += gapW; y = nextY;
      } else {
        const gapW = Math.round(between(64, Math.min(118, 82 + diff * 12)));
        const nextY = clamp(y + Math.round(between(-36, 36)), 290, 395);
        if (gapW < 108) for (let i = 0; i < 3; i++) coins.push({x: x + gapW * (i + 1) / 4, y: Math.min(y, nextY) - 52 - (i === 1 ? 14 : 0)});
        pits.push({x, w: gapW}); x += gapW; y = nextY;
      }
    } else if (r.layout === 'climb') {
      if (y <= 270) climbDir = 1; else if (y >= 390) climbDir = -1;
      y = clamp(y + climbDir * Math.round(between(24, L.step)), 260, 395);
    } else {
      y = clamp(y + Math.round(between(-L.step, L.step)), 280, 395);
    }
    if (prevY - y > 58) y = prevY - 58; // never ask for a step the hero cannot jump
    if (Math.abs(prevY - y) < 14) y = prevY; // no confusing tiny ledges
    const w = Math.round(between(L.len[0], L.len[1]));
    solids.push({x, y, w, h: 450 - y}); x += w;
  }
  const lastY = y; solids.push({x, y: lastY, w: 620, h: 450 - lastY}); x += 620;
  const width = x;
  // Treasure along the ground, floating platforms above it, and enemies on longer stretches.
  for (const s of solids) {
    const start = s.x === 0 ? 220 : s.x + 40;
    for (let cx = start; cx < s.x + s.w - 40; cx += 95 + rand() * 40) coins.push({x: Math.round(cx), y: s.y - 27});
    if (s.x > 0 && s.x < width - 700 && s.w > 200 && rand() < L.plat) {
      const pw = Math.round(between(70, 130)), px = Math.round(between(s.x + 20, s.x + s.w - pw - 20)), py = s.y - Math.round(between(72, 92));
      platforms.push({x: px, y: py, w: pw, h: 14, base: px, move: 0, speed: 0, phase: 0});
      coins.push({x: px + pw / 2, y: py - 24});
      if (r.layout === 'climb' && py > 200) { const qx = clamp(px + Math.round(between(-60, 60)), s.x, s.x + s.w - 90), qy = py - 74; platforms.push({x: qx, y: qy, w: 90, h: 14, base: qx, move: 0, speed: 0, phase: 0}); coins.push({x: qx + 45, y: qy - 24}); }
    }
    if (s.x > 400 && s.x < width - 700 && s.w >= 170 && rand() < .32 + diff * .14) {
      const range = Math.min(s.w / 2 - 34, 90), behavior = r.enemy.behavior;
      const fly = behavior === 'fly';
      enemies.push({x: s.x + s.w / 2, base: s.x + s.w / 2, baseY: fly ? s.y - 92 : s.y - 24, y: fly ? s.y - 92 : s.y - 24, w: 26, h: 24, range, speed: (.6 + rand() * .45) * (.8 + diff * .2), phase: rand() * 6.28, behavior, alive: true});
    }
  }
  const required = Math.min(coins.filter(c => solids.some(s => c.y === s.y - 27)).length, 4 + diff * 2);
  const P = PHYSICS[r.physics], c = r.colors;
  const colors = {skyTop: c.skyTop, skyBottom: c.skyBottom, far: c.far, mid: mix(c.far, c.skyBottom, .45), ground: mix(c.ground, '#000000', .28), groundTop: r.groundStyle === 'grass' || r.groundStyle === 'dirt' ? mix(GROUND_TOP[r.groundStyle], c.ground, .35) : GROUND_TOP[r.groundStyle], accent: c.accent, light: mix(c.accent, '#ffffff', .55), dark: mix(c.skyTop, '#000000', .55)};
  // Music: a short motif that repeats with variations, over a four-chord bass line.
  const scale = SCALES[r.music.scale], root = 48 + hash(clean[4] + r.music.scale) % 10;
  const motif = Array.from({length: 16}, (_, i) => rand() < (i % 4 === 3 ? .45 : .14) ? null : Math.floor(rand() * scale.length) + (rand() < .3 ? scale.length : 0));
  const tone = d => d === null ? null : root + 12 + scale[d % scale.length] + 12 * Math.floor(d / scale.length);
  const melody = [];
  for (let bar = 0; bar < 4; bar++) for (let i = 0; i < 16; i++) { let d = motif[i]; if (bar === 2 && d !== null) d = (d + 2) % (scale.length * 2); if (bar === 1 && i > 11) d = rand() < .5 ? null : Math.floor(rand() * scale.length); melody.push(tone(d)); }
  const chords = r.music.scale === 'major' || r.music.scale === 'pentatonic' ? [0, 9, 5, 7] : r.music.scale === 'blues' ? [0, 5, 0, 7] : [0, 8, 3, 7];
  const scenery = Array.from({length: 70}, () => ({x: rand() * 1600, y: rand(), s: rand(), v: rand()}));
  const particles = Array.from({length: 40}, () => ({x: rand() * 800, y: rand() * 450, s: rand()}));
  return {version: 2, seed: seed >>> 0, words: clean, recipe: r, title: r.title, story: r.story, width, physics: P, solids, platforms, pits, coins: coins.map(k => ({x: Math.round(k.x), y: Math.round(k.y), taken: false})), enemies, required, goal: {x: width - 110, y: lastY, kind: r.goal}, colors, hazard: r.hazard, backdrop: r.backdrop, particles: r.particles, particleField: particles, skyObject: r.skyObject, groundStyle: r.groundStyle, hero: r.hero, enemy: r.enemy, treasure: r.treasure, scenery, music: {tempo: r.music.tempo, lead: r.music.lead, drums: r.music.drums, root, melody, chords}};
}

// Cartridges save the answers, the seed and the recipe, so a game replays exactly.
export function serializeCartridge(level) {
  const record = {version: 2, seed: level?.seed, words: level?.words?.slice(), recipe: JSON.parse(JSON.stringify(level?.recipe ?? null))};
  if (!validCartridge(record)) throw new Error('Invalid cartridge.');
  return record;
}
function validCartridge(record) {
  return !!record && (record.version === 1 || (record.version === 2 && !!record.recipe && typeof record.recipe === 'object' && !Array.isArray(record.recipe))) && Number.isInteger(record.seed) && record.seed >= 0 && record.seed <= 0xffffffff && Array.isArray(record.words) && record.words.length === 5 && record.words.every(word => typeof word === 'string' && word.length <= 80 && word.trim() === word);
}
export function restoreCartridge(saved) {
  try {
    if (typeof saved === 'string') { if (saved.length > 16384) return null; saved = JSON.parse(saved); }
    if (!validCartridge(saved)) return null;
    // Version 1 cartridges (before the AI designer) are rebuilt with the keyword designer.
    return generateGame(saved.words.map(word => word === '' ? ' ' : word), saved.seed, saved.version === 2 ? saved.recipe : null);
  } catch { return null; }
}

export function createGameRuntime(canvas, original, onState = () => {}) {
  const ctx = canvas.getContext('2d'); canvas.width = 800; canvas.height = 450; canvas.tabIndex = 0;
  let level, hero, score, lives, camera, tick = 0, status = 'ready', frame, lastTime = 0, accumulator = 0, audio, musicTimer, step = 0, nextNote = 0, muted = false, dead = false, checkpoint, hint = 0;
  const keys = new Set(), C = original.colors, P = original.physics, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function reset() { level = JSON.parse(JSON.stringify(original)); hero = {x: 50, y: level.solids[0].y - 31, w: 22, h: 30, vx: 0, vy: 0, ground: false, immune: 0, face: 1, on: null}; checkpoint = {x: 50, y: hero.y}; score = 0; lives = 3; camera = 0; tick = 0; hint = 0; status = 'ready'; emit(); }
  function emit() { onState({status, score, lives, required: level.required, muted}); }
  function note(midi, when, duration, type, volume) { if (!audio || muted) return; const o = audio.createOscillator(), g = audio.createGain(); o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(volume, when + .012); g.gain.exponentialRampToValueAtTime(.001, when + duration); o.connect(g); g.connect(audio.destination); o.start(when); o.stop(when + duration + .02); }
  function scheduleMusic() {
    if (!audio || status !== 'playing') return; const m = level.music, eighth = 60 / m.tempo / 2;
    while (nextNote < audio.currentTime + .18) {
      const i = step % 64, mel = m.melody[i]; if (mel !== null) note(mel, nextNote, eighth * .8, m.lead, m.lead === 'sawtooth' || m.lead === 'square' ? .035 : .07);
      if (step % 4 === 0) note(m.root - 12 + m.chords[Math.floor(step / 16) % 4], nextNote, eighth * 2.8, 'triangle', .09);
      if (m.drums > 0 && step % 4 === 0) note(36, nextNote, .07, 'sine', .14);
      if (m.drums > 0 && step % 8 === 4) note(70, nextNote, .04, 'square', .025);
      if (m.drums > 1 && step % 2 === 1) note(96, nextNote, .02, 'square', .012);
      step++; nextNote += eighth;
    }
  }
  async function start() { if (dead) return; if (status === 'won' || status === 'lost') reset(); status = 'playing'; canvas.focus(); const A = window.AudioContext || window.webkitAudioContext; if (A) { try { audio ||= new A(); await audio.resume(); if (dead) return; nextNote = audio.currentTime + .03; clearInterval(musicTimer); scheduleMusic(); musicTimer = setInterval(scheduleMusic, 70); } catch {} } if (!dead) emit(); }
  function jump() { if (status === 'playing' && hero.ground) { hero.vy = -P.jump; hero.ground = false; hero.on = null; if (audio) note(72, audio.currentTime, .08, 'sine', .04); } }
  function keydown(e) { if (document.activeElement !== canvas) return; if (['ArrowLeft','ArrowRight','ArrowUp',' ','a','d','w','A','D','W','Escape'].includes(e.key)) { e.preventDefault(); keys.add(e.key.toLowerCase()); if (!e.repeat && [' ','ArrowUp','w','W'].includes(e.key)) jump(); if (e.key === 'Escape') { status = status === 'playing' ? 'paused' : status === 'paused' ? 'playing' : status; if (audio) nextNote = audio.currentTime + .03; emit(); } } }
  function keyup(e) { keys.delete(e.key.toLowerCase()); }
  function blur() { keys.clear(); if (status === 'playing') { status = 'paused'; emit(); } }
  window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup); window.addEventListener('blur', blur); canvas.addEventListener('blur', blur);
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  function hurt() { lives--; hero.immune = 100; if (audio) note(45, audio.currentTime, .25, 'square', .04); if (lives <= 0) status = 'lost'; emit(); }
  function update() {
    if (status !== 'playing') return; tick++; hero.immune = Math.max(0, hero.immune - 1); if (hint) hint--;
    for (const p of level.platforms) { const old = p.x; p.x = p.move ? p.base + Math.sin(tick * .02 * p.speed + p.phase) * p.move : p.base; p.dx = p.x - old; }
    const dir = ((keys.has('arrowright') || keys.has('d')) ? 1 : 0) - ((keys.has('arrowleft') || keys.has('a')) ? 1 : 0);
    if (dir) hero.face = dir;
    if (P.slide) { hero.vx = clamp(hero.vx + dir * .22, -4.2, 4.2); if (!dir) hero.vx *= hero.ground ? .965 : .99; } else hero.vx = dir * 3.8;
    if (hero.on) hero.x += hero.on.dx || 0;
    hero.x = clamp(hero.x + hero.vx, 0, level.width - hero.w);
    for (const s of level.solids) if (overlap(hero, s)) { if (hero.vy >= 0 && hero.y + hero.h - s.y <= 10) { hero.y = s.y - hero.h; continue; } if (hero.x + hero.w / 2 < s.x + s.w / 2) hero.x = s.x - hero.w; else hero.x = s.x + s.w; if (P.slide) hero.vx = 0; }
    const oldBottom = hero.y + hero.h; hero.vy = Math.min(P.fall, hero.vy + P.g); hero.y += hero.vy; hero.ground = false; hero.on = null;
    for (const s of level.solids) if (overlap(hero, s)) { if (hero.vy > 0) { hero.y = s.y - hero.h; hero.vy = 0; hero.ground = true; checkpoint = {x: clamp(hero.x, s.x + 2, s.x + s.w - hero.w - 2), y: hero.y}; } else { hero.y = s.y + s.h; hero.vy = 0; } }
    for (const p of level.platforms) if (hero.vy >= 0 && oldBottom <= p.y + 2 && hero.y + hero.h >= p.y && hero.x + hero.w > p.x && hero.x < p.x + p.w) { hero.y = p.y - hero.h; hero.vy = 0; hero.ground = true; hero.on = p; }
    if (hero.y > 470) { hurt(); hero.x = checkpoint.x; hero.y = checkpoint.y; hero.vx = 0; hero.vy = 0; if (status !== 'playing') return; }
    for (const k of level.coins) if (!k.taken && overlap(hero, {x: k.x - 10, y: k.y - 10, w: 20, h: 20})) { k.taken = true; score++; if (audio) note(81 + score % 5, audio.currentTime, .13, 'sine', .07); emit(); }
    for (const e of level.enemies) if (e.alive) {
      const t = tick * .018 * e.speed + e.phase;
      if (e.behavior === 'chase') { const dx = hero.x - e.x; if (Math.abs(dx) < 240 && Math.abs(hero.y - e.y) < 110) e.x = clamp(e.x + Math.sign(dx) * e.speed * 1.4, e.base - e.range, e.base + e.range); else e.x += clamp(e.base - e.x, -e.speed, e.speed); }
      else e.x = e.base + Math.sin(t) * e.range;
      e.y = e.behavior === 'fly' ? e.baseY + Math.sin(t * 2.2) * 22 : e.behavior === 'hop' ? e.baseY - Math.abs(Math.sin(t * 2.6)) * 38 : e.baseY;
      if (overlap(hero, e)) { if (hero.vy > 1 && oldBottom <= e.y + 10) { e.alive = false; hero.vy = -7; if (audio) note(64, audio.currentTime, .1, 'square', .04); } else if (!hero.immune) { hurt(); hero.vy = -6; if (status !== 'playing') return; } }
    }
    camera = clamp(hero.x - 260, 0, level.width - 800);
    if (hero.x > level.goal.x - 14) { if (score >= level.required) { status = 'won'; emit(); } else if (!hint) hint = 150; }
  }
  // ---- Drawing: everything is chunky pixel rectangles, so it works the same in any browser.
  function rect(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function disc(cx, cy, r, color) { for (let dy = -r; dy < r; dy += 2) { const w = Math.sqrt(Math.max(0, r * r - (dy + 1) * (dy + 1))) * 2; rect(cx - w / 2, cy + dy, w, 2, color); } }
  function tri(cx, top, h, w, color, down = false) { for (let i = 0; i < h; i += 3) { const ww = w * (i + 3) / h; rect(cx - ww / 2, down ? top + h - i - 3 : top + i, ww, 3, color); } }
  const wrap = (x, span) => ((x % span) + span) % span;
  function sky() {
    for (let i = 0; i < 12; i++) rect(0, i * 38, 800, 39, mixC(C.skyTop, C.skyBottom, i / 11));
    const sx = 640 - camera * .02;
    if (level.skyObject === 'sun') { disc(sx, 78, 30, C.light); disc(sx, 78, 22, '#fff4c8'); }
    else if (level.skyObject === 'moon') { disc(sx, 74, 24, '#f2efd8'); disc(sx + 10, 68, 20, mixC(C.skyTop, C.skyBottom, .2)); }
    else if (level.skyObject === 'planet') { disc(sx, 80, 34, C.accent); rect(sx - 56, 82, 112, 5, C.light); disc(sx - 10, 70, 6, C.light); }
  }
  function mixC(a, b, t) { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`; }
  function backdrop(layer) {
    const far = layer === 0, k = far ? .18 : .45, col = far ? C.far : C.mid, base = far ? 330 : 360, kind = level.backdrop;
    for (const s of level.scenery) {
      if ((s.v < .5) !== far) continue;
      const x = wrap(s.x - camera * k, 1600) - 200, size = 30 + s.s * (far ? 70 : 45); if (x < -220 || x > 900) continue;
      if (kind === 'hills' || kind === 'dunes') { const rx = size * (kind === 'dunes' ? 2.4 : 1.6), ry = size * (kind === 'dunes' ? .55 : .95); for (let dy = 0; dy < ry; dy += 3) { const w = 2 * rx * Math.sqrt(1 - ((ry - dy) / ry) ** 2); rect(x - w / 2, base - ry + dy, w, 3, col); } rect(x - rx, base, rx * 2, 120, col); }
      else if (kind === 'mountains' || kind === 'volcano') { tri(x, base - size * 2.2, size * 2.2, size * 2.6, col); if (kind === 'mountains') tri(x, base - size * 2.2, size * .5, size * .6, '#f4f6fa'); else if (far && s.s > .55) { rect(x - size * .25, base - size * 2.2, size * .5, 6, '#ff8c2a'); for (let j = 0; j < 3; j++) disc(x + Math.sin(tick * .01 + j) * 8, base - size * 2.2 - 14 - j * 18 - (tick * .2) % 18, 6 + j * 3, mixC(C.far, '#000000', .3)); } }
      else if (kind === 'pines') { rect(x - 3, base - size * 1.3, 6, size * 1.3, col); for (let j = 0; j < 3; j++) tri(x, base - size * 1.9 + j * size * .35, size * .8, size * (.8 + j * .25), col); if (level.particles === 'snow') tri(x, base - size * 1.9, size * .25, size * .3, '#ffffff'); }
      else if (kind === 'trees') { rect(x - 4, base - size * 1.1, 8, size * 1.1, col); disc(x, base - size * 1.25, size * .55, col); }
      else if (kind === 'palms') { for (let j = 0; j < 8; j++) rect(x + j * j * .5, base - j * size * .16, 6, size * .17, col); const tx = x + 25, ty = base - size * 1.3; for (const d of [-1, 1]) for (let j = 0; j < 5; j++) rect(tx + d * j * 9 - 4, ty + j * j * 1.2, 12, 5, col); }
      else if (kind === 'city' || kind === 'factory') { const h = size * 2.2, w = 34 + s.s * 30; rect(x, base - h, w, h + 100, col); if (kind === 'factory') { rect(x + w - 12, base - h - 40, 9, 40, col); disc(x + w - 8 + Math.sin(tick * .02 + s.x) * 4, base - h - 52 - (tick * .25 + s.x) % 30, 8, mixC(C.mid, '#ffffff', .5)); } for (let j = 0; j < h / 18 - 1; j++) for (let q = 0; q < w / 12 - 1; q++) if ((s.x + j * 3 + q) % 3) rect(x + 5 + q * 12, base - h + 8 + j * 18, 5, 8, (j + q + Math.floor(s.v * 9)) % 4 ? C.accent : C.dark); }
      else if (kind === 'stars' || kind === 'planets') { if (far && kind === 'planets' && s.s > .8) { disc(x, 140 + s.v * 120, 20 + s.s * 14, col); rect(x - 40, 140 + s.v * 120 + 2, 80, 3, C.light); } else { tri(x, base - size * .7, size * .7, size * 1.6, col); } }
      else if (kind === 'cave') { tri(x, 0, size * 1.6, size * .7, col, true); tri(x + 60, base - size * .8, size * .8, size * .5, col); }
      else if (kind === 'castle') { const w = 40 + s.s * 30, h = size * 2; rect(x, base - h, w, h + 100, col); for (let q = 0; q < w; q += 12) rect(x + q, base - h - 8, 7, 8, col); rect(x + w / 2 - 4, base - h + 20, 8, 14, C.dark); if (s.s > .6) { rect(x + w / 2, base - h - 40, 2, 32, col); rect(x + w / 2 + 2, base - h - 40, 16, 9, C.accent); } }
      else if (kind === 'clouds') { const cy = 120 + s.v * 220; disc(x, cy, size * .5, far ? mixC(C.far, '#ffffff', .4) : '#ffffff'); disc(x + size * .5, cy + 6, size * .4, far ? mixC(C.far, '#ffffff', .4) : '#ffffff'); disc(x - size * .5, cy + 8, size * .35, far ? mixC(C.far, '#ffffff', .4) : '#ffffff'); }
      else if (kind === 'mushrooms') { rect(x - 5, base - size * 1.4, 10, size * 1.4, mixC(col, '#ffffff', .4)); for (let dy = 0; dy < size * .5; dy += 2) { const w = Math.sqrt(1 - (1 - dy / (size * .5)) ** 2) * size * 1.2; rect(x - w / 2, base - size * 1.9 + dy, w, 2, far ? col : C.accent); } if (!far) for (let j = 0; j < 3; j++) rect(x - size * .3 + j * size * .3, base - size * 1.75, 6, 5, '#ffffff'); }
      else if (kind === 'coral') { for (let j = 0; j < 5; j++) rect(x + Math.sin(tick * .03 + j + s.x) * 4 * j / 5, base - j * size * .25, 7, size * .26, far ? col : C.accent); rect(x + 20, base - size * .7, 14, size * .7, col); rect(x + 14, base - size * .9, 6, size * .4, col); rect(x + 34, base - size * .8, 6, size * .3, col); }
      else if (kind === 'ruins') { if (s.s > .5) { rect(x, base - size * 1.2, 16, size * 1.2, col); rect(x - 4, base - size * 1.2, 24, 6, col); } else { rect(x, base - 26, 18, 26, col); rect(x + 2, base - 30, 14, 6, col); rect(x + 30, base - size, 4, size, col); rect(x + 22, base - size * .8, 20, 3, col); } }
      else if (kind === 'candy') { if (s.s > .5) { rect(x - 2, base - size * 1.2, 4, size * 1.2, '#ffffff'); disc(x, base - size * 1.25, 14, far ? col : C.accent); rect(x - 10, base - size * 1.27, 20, 3, '#ffffff'); } else { for (let j = 0; j < 6; j++) rect(x, base - size * 1.2 + j * size * .2, 7, size * .2, j % 2 ? '#ffffff' : '#e84a6a'); rect(x, base - size * 1.25, 18, 6, '#e84a6a'); } }
    }
  }
  function weather() {
    const kind = level.particles; if (kind === 'none') return;
    for (const p of level.particleField) {
      const t = tick, s = p.s;
      if (kind === 'snow') rect(wrap(p.x + Math.sin(t * .02 + s * 9) * 12 - camera * .3, 800), wrap(p.y + t * (.4 + s * .5), 450), 3, 3, '#ffffff');
      else if (kind === 'rain') rect(wrap(p.x - t * 1.5 - camera * .3, 800), wrap(p.y + t * (6 + s * 3), 450), 2, 10, mixC(C.skyBottom, '#ffffff', .5));
      else if (kind === 'leaves' || kind === 'petals') rect(wrap(p.x - t * .6 - camera * .3, 800), wrap(p.y + t * (.5 + s * .4) + Math.sin(t * .05 + s * 7) * 8, 450), 5, 3, kind === 'petals' ? '#ffb3cf' : C.accent);
      else if (kind === 'embers') rect(wrap(p.x + Math.sin(t * .04 + s * 6) * 8 - camera * .3, 800), wrap(p.y - t * (.6 + s), 450), 3, 3, s > .5 ? '#ff8c2a' : '#ffd36b');
      else if (kind === 'bubbles') { const bx = wrap(p.x + Math.sin(t * .03 + s * 5) * 6 - camera * .3, 800), by = wrap(p.y - t * (.5 + s * .6), 450), r = 3 + s * 4; rect(bx, by, r, 1, '#d8f4ff'); rect(bx, by + r, r, 1, '#d8f4ff'); rect(bx, by, 1, r, '#d8f4ff'); rect(bx + r, by, 1, r + 1, '#d8f4ff'); }
      else if (kind === 'stars') { if ((t + s * 60) % 90 > 20) rect(wrap(p.x - camera * .05, 800), p.y * .6, 2, 2, '#ffffff'); }
      else if (kind === 'fireflies') { if ((t + s * 80) % 120 > 30) rect(wrap(p.x + Math.sin(t * .02 + s * 9) * 30 - camera * .5, 800), 160 + p.y * .5 + Math.cos(t * .025 + s * 5) * 20, 3, 3, '#f8ff9a'); }
      else if (kind === 'sand') rect(wrap(p.x - t * 4 * (.5 + s) - camera * .3, 800), p.y, 14, 1, mixC(C.accent, '#ffffff', .3));
    }
  }
  function hazards() {
    for (const p of level.pits) {
      const x = p.x - camera; if (x > 820 || x + p.w < -20) continue;
      if (level.hazard === 'water' || level.hazard === 'slime' || level.hazard === 'lava') { const col = level.hazard === 'water' ? '#3f8fd0' : level.hazard === 'lava' ? '#e2531d' : '#7bc94a', top = level.hazard === 'water' ? '#a6dcf5' : level.hazard === 'lava' ? '#ffc04a' : '#c8f28a'; rect(x, 414, p.w, 36, col); for (let q = 0; q < p.w; q += 16) rect(x + q, 412 + Math.sin(tick * .08 + q * .3) * 2, 10, 3, top); if (level.hazard !== 'water' && tick % 40 < 20) disc(x + wrap(p.x * 7 + tick, p.w), 418, 3, top); }
      else if (level.hazard === 'spikes') { rect(x, 436, p.w, 14, '#4a4552'); for (let q = 4; q < p.w - 8; q += 14) tri(x + q + 6, 418, 18, 12, '#c9cdd6'); }
      else for (let i = 0; i < 4; i++) rect(x, 380 + i * 18, p.w, 18, mixC(C.dark, '#000000', i / 4));
    }
  }
  function ground(s) {
    const x = s.x - camera; if (x > 820 || x + s.w < -20) return; const st = level.groundStyle;
    rect(x, s.y, s.w, 450 - s.y, C.ground); rect(x, s.y, s.w, 8, C.groundTop);
    for (let q = 6; q < s.w - 6; q += 22) {
      if (st === 'grass') { rect(x + q, s.y - 3, 3, 4, C.groundTop); rect(x + q + 5, s.y - 5, 2, 6, C.groundTop); }
      else if (st === 'snow' || st === 'cloud') rect(x + q, s.y + 7, 12, 4, C.groundTop);
      else if (st === 'stone') { const row = (q / 22) % 2; rect(x + q, s.y + 20, 20, 2, mixC(C.ground, '#000000', .25)); rect(x + q + (row ? 0 : 10), s.y + 8, 2, 12, mixC(C.ground, '#000000', .25)); rect(x + q + (row ? 10 : 0), s.y + 22, 2, 12, mixC(C.ground, '#000000', .25)); }
      else if (st === 'rock') { rect(x + q + (q * 13) % 9, s.y + 14 + (q * 7) % 22, 6 + (q % 3) * 2, 4, mixC(C.ground, '#ffffff', .12)); rect(x + q + 4, s.y + 30 + (q * 5) % 16, 5, 3, mixC(C.ground, '#000000', .2)); }
      else if (st === 'metal') { rect(x + q, s.y + 14, 3, 3, C.light); rect(x + q, s.y + 30, 18, 3, C.dark); }
      else if (st === 'candy') rect(x + q, s.y, 11, 8, '#ffffff');
      else if (st === 'ice') rect(x + q, s.y + 2, 8, 2, '#ffffff');
      else if (st === 'sand') rect(x + q + (q * 7) % 11, s.y + 18 + (q * 3) % 20, 3, 2, C.groundTop);
      else if (st === 'coral') { rect(x + q, s.y - 6, 4, 6, C.accent); rect(x + q + 8, s.y + 18, 5, 4, C.groundTop); }
      else rect(x + q, s.y + 18, 4, 3, C.groundTop);
    }
  }
  function platform(p) { const x = p.x - camera; if (x > 820 || x + p.w < -20) return; rect(x, p.y, p.w, p.h, C.ground); rect(x, p.y, p.w, 5, C.groundTop); if (p.move) { rect(x + 6, p.y + 7, 6, 3, C.light); rect(x + p.w - 12, p.y + 7, 6, 3, C.light); } }
  function treasure(k) {
    const x = k.x - camera, y = k.y + Math.sin(tick * .08 + k.x) * 3, c = level.treasure.color, hi = '#fff8e0', sh = level.treasure.shape; if (x < -20 || x > 820) return;
    if (sh === 'star') { rect(x - 2, y - 9, 4, 18, c); rect(x - 9, y - 3, 18, 5, c); rect(x - 5, y - 6, 10, 12, c); }
    else if (sh === 'key') { rect(x - 8, y - 6, 9, 10, c); rect(x, y - 2, 11, 4, c); rect(x + 6, y + 1, 3, 5, c); rect(x - 5, y - 3, 3, 4, C.dark); }
    else if (sh === 'fruit') { disc(x, y + 1, 8, c); rect(x, y - 10, 2, 5, '#6b4a2a'); rect(x + 2, y - 10, 6, 3, '#5aae4a'); }
    else if (sh === 'coin') { disc(x, y, 8, c); rect(x - 1, y - 5, 2, 10, hi); }
    else if (sh === 'heart') { disc(x - 4, y - 2, 5, c); disc(x + 4, y - 2, 5, c); tri(x, y, 9, 18, c, true); }
    else if (sh === 'crystal') { tri(x, y - 11, 8, 12, c); rect(x - 6, y - 3, 12, 6, c); tri(x, y + 3, 8, 12, c, true); }
    else if (sh === 'orb') { disc(x, y, 8, c); disc(x - 3, y - 3, 3, hi); }
    else if (sh === 'book') { rect(x - 8, y - 7, 16, 14, c); rect(x - 6, y - 5, 2, 10, hi); rect(x + 6, y - 6, 2, 12, '#f4ead2'); }
    else if (sh === 'shell') { for (let i = 0; i < 4; i++) rect(x - 8 + i * 2, y - 4 - i * 2, 16 - i * 4, 3, c); rect(x - 3, y + 1, 6, 4, c); }
    else if (sh === 'crown') { rect(x - 9, y - 1, 18, 7, c); for (const d of [-8, -1, 6]) rect(x + d, y - 8, 3, 8, c); }
    else if (sh === 'mushroom') { rect(x - 3, y, 6, 8, '#f4ead2'); disc(x, y - 1, 9, c); rect(x - 4, y - 6, 3, 3, hi); }
    else if (sh === 'bone') { rect(x - 8, y - 2, 16, 4, c); disc(x - 9, y - 3, 3, c); disc(x - 9, y + 2, 3, c); disc(x + 9, y - 3, 3, c); disc(x + 9, y + 2, 3, c); }
    else if (sh === 'flower') { for (const [dx, dy] of [[0, -6], [6, 0], [0, 6], [-6, 0]]) disc(x + dx, y + dy, 4, c); disc(x, y, 3, '#ffe27a'); }
    else if (sh === 'cookie') { disc(x, y, 8, c); for (const [dx, dy] of [[-3, -2], [3, 1], [-1, 4]]) rect(x + dx, y + dy, 3, 3, '#5a3a22'); }
    else { rect(x - 5, y - 6, 10, 12, c); rect(x - 8, y - 2, 16, 5, c); rect(x - 2, y - 4, 3, 5, hi); }
  }
  function enemy(e) {
    const x = e.x - camera, y = e.y, c = level.enemy.color, d = C.dark, lk = level.enemy.look, f = Math.floor(tick / 10) % 2; if (x < -40 || x > 840) return;
    const eyes = (ey = y + 8) => { rect(x + 6, ey, 4, 4, '#ffffff'); rect(x + 16, ey, 4, 4, '#ffffff'); rect(x + 7, ey + 1, 2, 2, d); rect(x + 17, ey + 1, 2, 2, d); };
    if (lk === 'ghost') { rect(x, y + 4, 26, 18, c); disc(x + 13, y + 6, 13, c); for (let j = 0; j < 4; j++) rect(x + j * 7, y + 21, 4, 4 + ((j + f) % 2) * 2, c); eyes(); }
    else if (lk === 'slime' || lk === 'blob') { rect(x - 2, y + 10, 30, 14, c); disc(x + 13, y + 12, 12, c); rect(x + 4, y + 6, 4, 3, '#ffffff'); eyes(y + 12); }
    else if (lk === 'bat') { rect(x + 7, y + 6, 12, 12, c); for (const s of [-1, 1]) { const wx = s < 0 ? x - 6 : x + 19; rect(wx, y + (f ? 2 : 8), 13, 6, c); } rect(x + 8, y + 2, 3, 5, c); rect(x + 15, y + 2, 3, 5, c); rect(x + 9, y + 10, 2, 2, '#ff5a5a'); rect(x + 15, y + 10, 2, 2, '#ff5a5a'); }
    else if (lk === 'bird') { rect(x + 3, y + 8, 20, 12, c); rect(x + (f ? 4 : 8), y + (f ? 2 : 6), 14, 5, mixC(c, '#000000', .2)); rect(x + 22, y + 11, 6, 3, '#f2b03a'); rect(x + 16, y + 10, 3, 3, d); }
    else if (lk === 'fish') { rect(x + 2, y + 6, 20, 14, c); rect(x - 6, y + 4 + f * 2, 8, 16 - f * 4, c); rect(x + 10, y + 2, 6, 5, mixC(c, '#000000', .2)); rect(x + 16, y + 10, 3, 3, d); rect(x + 18, y + 16, 5, 2, d); }
    else if (lk === 'robot') { rect(x + 2, y + 4, 22, 18, c); rect(x + 11, y - 4, 3, 8, c); rect(x + 9, y - 6, 7, 3, '#efaf6d'); rect(x + 5, y + 8, 16, 6, d); rect(x + 7, y + 10, 4, 2, '#ff6a5a'); rect(x + 15, y + 10, 4, 2, '#ff6a5a'); rect(x + 4, y + 22, 6, 3 - f, d); rect(x + 16, y + 22, 6, 2 + f, d); }
    else if (lk === 'skeleton') { disc(x + 13, y + 6, 8, '#eeeae0'); rect(x + 9, y + 5, 3, 3, d); rect(x + 15, y + 5, 3, 3, d); rect(x + 11, y + 14, 4, 10, '#eeeae0'); for (let j = 0; j < 3; j++) rect(x + 6, y + 15 + j * 3, 14, 1, '#eeeae0'); rect(x + 8, y + 22, 3, 3, '#eeeae0'); rect(x + 15, y + 22, 3, 3, '#eeeae0'); }
    else if (lk === 'knight') { rect(x + 4, y + 2, 18, 22, c); rect(x + 6, y + 7, 14, 3, d); rect(x + 10, y - 3, 6, 6, C.accent); rect(x + 22, y + 4, 3, 18, '#d8dde6'); }
    else if (lk === 'bug') { disc(x + 13, y + 14, 10, c); rect(x + 12, y + 5, 2, 18, d); for (let j = 0; j < 3; j++) { rect(x - 2, y + 12 + j * 4 + f, 5, 2, d); rect(x + 23, y + 12 + j * 4 - f, 5, 2, d); } rect(x + 6, y + 2, 2, 5, d); rect(x + 18, y + 2, 2, 5, d); }
    else if (lk === 'plant') { rect(x + 11, y + 12, 4, 12, '#4f9a4a'); rect(x + 3, y + 18, 8, 4, '#4f9a4a'); disc(x + 13, y + 9, 10, c); rect(x + 6, y + 9 + f, 14, 3, d); for (let j = 0; j < 4; j++) rect(x + 7 + j * 3, y + 9 + f, 2, 2, '#ffffff'); }
    else if (lk === 'alien') { rect(x + 5, y + 8, 16, 16, c); disc(x + 13, y + 7, 10, c); rect(x + 7, y + 4, 5, 6, d); rect(x + 15, y + 4, 5, 6, d); rect(x + 4, y - 4, 2, 6, c); rect(x + 20, y - 4, 2, 6, c); }
    else if (lk === 'snowman') { disc(x + 13, y + 17, 9, '#f8fbff'); disc(x + 13, y + 5, 7, '#f8fbff'); rect(x + 10, y + 3, 2, 2, d); rect(x + 15, y + 3, 2, 2, d); rect(x + 12, y + 6, 6, 2, '#f2903a'); rect(x + 8, y - 3, 10, 4, c); }
    else if (lk === 'golem') { rect(x, y + 2, 26, 22, c); rect(x + 3, y + 5, 6, 4, mixC(c, '#000000', .25)); rect(x + 6, y + 9, 4, 4, '#ffd36b'); rect(x + 16, y + 9, 4, 4, '#ffd36b'); rect(x - 4, y + 10 + f, 5, 10, c); rect(x + 25, y + 10 - f, 5, 10, c); }
    else { rect(x, y + 5, 26, 17, c); rect(x + 4, y, 18, 8, c); rect(x, y - 4, 5, 10, c); rect(x + 21, y - 4, 5, 10, c); eyes(); rect(x + 3, y + 22, 6, 3 - f, c); rect(x + 17, y + 22, 6, 2 + f, c); }
  }
  function goal() {
    const g = level.goal, x = g.x - camera, y = g.y, ready = score >= level.required; if (x > 840) return;
    if (g.kind === 'door') { rect(x - 4, y - 70, 44, 70, C.dark); rect(x, y - 66, 36, 66, ready ? '#ffd36b' : mixC(C.ground, '#000000', .2)); rect(x + 26, y - 36, 4, 4, C.light); }
    else if (g.kind === 'portal') { for (let i = 0; i < 5; i++) disc(x + 18, y - 40, 30 - i * 5, i % 2 ? (ready ? C.accent : C.dark) : (ready ? C.light : C.mid)); disc(x + 18 + Math.sin(tick * .1) * 8, y - 40 + Math.cos(tick * .1) * 8, 4, '#ffffff'); }
    else if (g.kind === 'chest') { rect(x, y - 26, 40, 26, '#8a5a32'); rect(x, y - (ready ? 44 : 34), 40, ready ? 10 : 10, '#a8703e'); rect(x, y - 16, 40, 3, '#e8b93a'); rect(x + 17, y - 20, 6, 8, '#e8b93a'); if (ready && tick % 30 < 15) rect(x + 12, y - 52, 16, 4, '#fff1a8'); }
    else { rect(x, y - 82, 5, 82, C.light); rect(x + 5, y - 82, 38, 22, ready ? '#83d9a0' : '#bc8f6d'); }
  }
  function drawHero() {
    if (hero.immune && tick % 10 >= 5) return;
    const h = level.hero, x = hero.x - camera, y = hero.y, c = h.color, c2 = h.color2, d = C.dark, skin = '#f2cc9c', face = hero.face, step = hero.vx && hero.ground ? Math.floor(tick / 7) % 2 * 3 : 0;
    const flip = (dx, w) => face > 0 ? x + dx : x + 22 - dx - w;
    const eye = (ey = y + 6, col = d) => rect(flip(14, 3), ey, 3, 3, col);
    const legs = (col = c) => { rect(flip(3, 6), y + 26, 6, 4 + step, col); rect(flip(13, 6), y + 26, 6, 7 - step, col); };
    // tail behind the body
    if (h.tail === 'fluffy') { rect(flip(-11, 13), y + 12, 13, 10, c); rect(flip(-14, 6), y + 10, 6, 6, c2); }
    else if (h.tail === 'thin') { rect(flip(-6, 7), y + 16, 7, 3, c); rect(flip(-8, 3), y + 10, 3, 8, c); }
    else if (h.tail === 'thick') { rect(flip(-10, 12), y + 18, 12, 8, c); rect(flip(-16, 7), y + 22, 7, 5, c); }
    else if (h.tail === 'fin') { rect(flip(-8, 9), y + 12, 9, 12, c2); }
    const b = h.body;
    if (b === 'bird') { rect(flip(2, 18), y + 4, 18, 24, c); rect(flip(6, 12), y + 10, 12, 16, c2); rect(flip(19, 6), y + 9, 6, 4, '#f2a03a'); eye(y + 6, '#ffffff'); rect(flip(15, 2), y + 7, 2, 2, d); rect(flip(-1, 5), y + 12 + step, 5, 10, c); legs('#f2a03a'); }
    else if (b === 'dino') { rect(flip(2, 18), y + 10, 18, 18, c); rect(flip(8, 16), y, 16, 12, c); rect(flip(10, 10), y + 16, 10, 10, c2); for (let j = 0; j < 3; j++) rect(flip(2 + j * 5, 3), y + 6 - j, 3, 4, c2); rect(flip(18, 4), y + 9, 4, 2, d); eye(y + 3); legs(); }
    else if (b === 'robot') { rect(flip(1, 20), y + 1, 20, 14, c); rect(flip(3, 16), y + 15, 16, 12, mixC(c, '#000000', .2)); rect(flip(12, 7), y + 5, 7, 4, c2); rect(flip(6, 4), y + 18, 4, 4, c2); legs(mixC(c, '#000000', .35)); }
    else if (b === 'blob') { rect(flip(0, 22), y + 10, 22, 20, c); disc(x + 11, y + 12, 11, c); rect(flip(4, 5), y + 6, 5, 3, c2); eye(y + 12); rect(flip(8, 8), y + 20, 8, 2, d); }
    else if (b === 'alien') { rect(flip(4, 14), y + 14, 14, 13, c2); disc(x + 11, y + 8, 10, c); rect(flip(12, 5), y + 5, 5, 6, d); legs(c); }
    else if (b === 'astronaut') { rect(flip(2, 18), y + 12, 18, 15, c); disc(x + 11, y + 7, 10, c); rect(flip(8, 12), y + 3, 12, 8, mixC(c2, '#1a2a4a', .5)); rect(flip(-2, 5), y + 13, 5, 10, mixC(c, '#000000', .2)); legs(c); }
    else {
      const torso = b === 'animal' ? c : c, head = b === 'animal' ? c : skin;
      rect(flip(3, 16), y + 12, 16, 15, b === 'ninja' ? c : b === 'knight' ? mixC(c, '#ffffff', .2) : torso);
      rect(flip(2, 18), y + 1, 18, 13, head);
      if (b === 'animal') { rect(flip(12, 9), y + 7, 9, 6, c2); rect(flip(20, 3), y + 7, 3, 3, d); eye(y + 4); }
      else if (b === 'ninja') { rect(flip(2, 18), y + 1, 18, 5, c); rect(flip(2, 18), y + 10, 18, 4, c); rect(flip(-4, 7), y + 3, 7, 3, c2); eye(y + 6); }
      else if (b === 'knight') { rect(flip(2, 18), y, 18, 14, mixC(c, '#ffffff', .2)); rect(flip(9, 13), y + 6, 13, 2, d); rect(flip(8, 4), y - 5, 4, 6, c2); rect(flip(21, 3), y + 10, 3, 18, '#d8dde6'); }
      else if (b === 'pirate') { rect(flip(3, 16), y + 12, 16, 15, '#f2f2f2'); rect(flip(3, 16), y + 16, 16, 3, c); rect(flip(0, 22), y - 1, 22, 5, c2); rect(flip(4, 14), y - 6, 14, 6, c2); eye(); }
      else if (b === 'wizard') { rect(flip(1, 20), y + 12, 20, 17, c); rect(flip(0, 24), y, 24, 4, c); rect(flip(5, 12), y - 9, 12, 10, c); rect(flip(9, 5), y - 15, 5, 7, c); rect(flip(7, 3), y - 5, 3, 3, c2); eye(); rect(flip(9, 10), y + 10, 10, 5, '#f4f4f4'); }
      else { eye(); }
      legs(b === 'animal' ? c : b === 'ninja' ? c : mixC(c, '#000000', .35));
    }
    // ears / horns / antenna on top
    if (h.ears === 'pointy') { rect(flip(2, 6), y - 6, 6, 8, c); rect(flip(14, 6), y - 6, 6, 8, c); rect(flip(4, 2), y - 3, 2, 4, c2); }
    else if (h.ears === 'long') { rect(flip(3, 5), y - 16, 5, 18, c); rect(flip(14, 5), y - 16, 5, 18, c); rect(flip(4, 3), y - 13, 3, 12, c2); }
    else if (h.ears === 'round') { disc(x + 4, y + 1, 4, c); disc(x + 18, y + 1, 4, c); }
    else if (h.ears === 'floppy') { rect(flip(-1, 5), y + 1, 5, 14, mixC(c, '#000000', .2)); rect(flip(18, 5), y + 1, 5, 14, mixC(c, '#000000', .2)); }
    else if (h.ears === 'horns') { rect(flip(3, 4), y - 7, 4, 8, '#f4ead2'); rect(flip(15, 4), y - 7, 4, 8, '#f4ead2'); }
    else if (h.ears === 'antenna') { rect(flip(10, 2), y - 8, 2, 9, d); rect(flip(9, 4), y - 11, 4, 4, c2); }
    // accessory
    const a = h.accessory;
    if (a === 'hat') { rect(flip(-1, 24), y - 1, 24, 4, c2); rect(flip(4, 14), y - 8, 14, 8, c2); }
    else if (a === 'cape') rect(flip(-3, 5), y + 12, 5, 16 + step, c2);
    else if (a === 'crown') { rect(flip(4, 14), y - 4, 14, 5, '#e8b93a'); for (const dx of [4, 10, 16]) rect(flip(dx, 2), y - 8, 2, 4, '#e8b93a'); }
    else if (a === 'scarf') { rect(flip(2, 18), y + 12, 18, 4, c2); rect(flip(-2, 5), y + 14 + (tick % 20 < 10 ? 0 : 2), 5, 8, c2); }
    else if (a === 'helmet') { rect(flip(1, 20), y - 2, 20, 6, c2); }
    else if (a === 'goggles') { rect(flip(2, 18), y + 4, 18, 3, d); rect(flip(12, 7), y + 3, 7, 5, '#9adcf2'); }
    else if (a === 'bow') { rect(flip(3, 5), y - 4, 5, 5, c2); rect(flip(9, 5), y - 4, 5, 5, c2); }
    else if (a === 'eyepatch') { rect(flip(12, 7), y + 5, 7, 4, d); rect(flip(2, 18), y + 3, 18, 1, d); }
  }
  function hud() {
    rect(12, 12, 300, 32, '#101a25'); ctx.font = '14px monospace'; ctx.fillStyle = '#f1dec0'; ctx.textAlign = 'left';
    ctx.fillText(`${String(level.treasure.name || 'treasure').toUpperCase().slice(0, 14)} ${score}/${level.required}`, 24, 33);
    for (let i = 0; i < 3; i++) { const hx = 230 + i * 24, col = i < lives ? '#ff6b7a' : '#3a4450'; disc(hx - 3, 26, 4, col); disc(hx + 3, 26, 4, col); tri(hx, 27, 7, 14, col, true); }
    if (hint && status === 'playing') { rect(200, 70, 400, 34, '#15212bef'); ctx.textAlign = 'center'; ctx.fillStyle = C.light; ctx.fillText(`Find ${level.required - score} more ${level.treasure.name || 'treasure'} first!`, 400, 92); ctx.textAlign = 'left'; }
  }
  function overlay() {
    if (status === 'playing') return;
    rect(110, 128, 580, 170, '#15212bef'); ctx.textAlign = 'center'; ctx.fillStyle = C.light; ctx.font = 'bold 22px monospace';
    ctx.fillText(status === 'won' ? 'YOU BROUGHT IT HOME!' : status === 'lost' ? 'ONE MORE ADVENTURE?' : status === 'paused' ? 'PAUSED' : String(level.title).toUpperCase().slice(0, 40), 400, 168);
    ctx.font = '13px monospace'; ctx.fillStyle = '#eee3ce';
    ctx.fillText(status === 'won' ? `${score} ${level.treasure.name || 'treasures'} found. A good day.` : status === 'lost' ? 'Press Play to try again.' : status === 'paused' ? 'Click Play to continue.' : String(level.story).slice(0, 70), 400, 200);
    if (status === 'ready' && String(level.story).length > 70) ctx.fillText(String(level.story).slice(70, 140), 400, 220);
    ctx.fillText(`Collect ${level.required} ${level.treasure.name || 'treasures'}, reach the goal. Jump on enemies.`, 400, 250);
    ctx.fillText('Arrows or A / D move · Space jumps · Esc pauses', 400, 274); ctx.textAlign = 'left';
  }
  function render() {
    sky(); backdrop(0); backdrop(1); hazards();
    for (const s of level.solids) ground(s);
    for (const p of level.platforms) platform(p);
    for (const k of level.coins) if (!k.taken) treasure(k);
    goal();
    for (const e of level.enemies) if (e.alive) enemy(e);
    drawHero(); weather(); hud(); overlay();
  }
  function loop(time) { if (dead) return; const delta = Math.min(80, time - lastTime); lastTime = time; accumulator += delta; while (accumulator >= 1000 / 60) { update(); accumulator -= 1000 / 60; } render(); frame = requestAnimationFrame(loop); }
  reset(); frame = requestAnimationFrame(loop);
  return {start, restart() { reset(); return start(); }, mute() { muted = !muted; emit(); }, press(key) { keys.add(key); canvas.focus(); }, release(key) { keys.delete(key); }, jump, state: () => ({hero: {...hero}, status, score, lives}), dispose() { dead = true; cancelAnimationFrame(frame); clearInterval(musicTimer); audio?.close(); window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', blur); canvas.removeEventListener('blur', blur); }};
}

export function exportGameHTML(level) {
  const data = JSON.stringify(level).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Workshop Adventure</title><style>body{margin:0;background:#192127;color:#eadfc8;font:16px system-ui;text-align:center;padding:24px}canvas{width:min(100%,1000px);image-rendering:pixelated;border:6px solid #5c5143;border-radius:8px;display:block;margin:20px auto}button{font:inherit;padding:12px 24px;margin:6px;border:1px solid #ac956e;border-radius:6px;background:#e6b571;color:#26241f;cursor:pointer}p{color:#bbb3a2}</style><h1 id="title"></h1><p id="story"></p><canvas aria-label="Platform game: arrows to move, space to jump"></canvas><button id="play">Play</button><button id="restart">Start over</button><button id="mute">Sound on / off</button><p>Move: arrows or A / D · Jump: Space · Pause: Escape</p><script>const level=${data};document.querySelector('#title').textContent=level.title;document.querySelector('#story').textContent=level.story;const game=(${createGameRuntime.toString()})(document.querySelector('canvas'),level);document.querySelector('#play').onclick=()=>game.start();document.querySelector('#restart').onclick=()=>game.restart();document.querySelector('#mute').onclick=()=>game.mute();<\/script></html>`;
}

/** design(words) is optional: it asks the local AI for a recipe and resolves {recipe} or throws. */
export function mountGameMaker(container, {report = () => {}, savedCartridge = null, onCartridge = () => {}, design = null} = {}) {
  container.innerHTML = `<section class="gm-studio"><div class="gm-heading"><span class="gm-label">CARTRIDGE NO. 08 / GAME MAKER</span><h2>Five blanks. One little adventure.</h2><p>Your local AI reads your answers and designs the world, hero, enemies, hazards, layout and music to match.</p></div><div class="gm-layout"><form class="gm-form"><label>Our hero is…<input name="hero" value="a fox" maxlength="80" required></label><label>Lost somewhere in…<input name="world" value="a moon forest" maxlength="80" required></label><label>Chased by…<input name="enemy" value="grumpy robots" maxlength="80" required></label><label>Trying to find…<input name="treasure" value="fallen stars" maxlength="80" required></label><label>The adventure feels…<input name="mood" value="bright and adventurous" maxlength="80" required></label><button class="gm-generate" type="submit">✦ &nbsp; MAKE A CARTRIDGE</button><p class="gm-note">Be specific: "a penguin pirate", "a lava cave at night", "bats that swoop". Designing takes a few seconds; the game is built and played right here.</p></form><div class="gm-preview"><div class="gm-cartridge"><span class="gm-title">YOUR NEXT ADVENTURE</span><span class="gm-seed"></span></div><canvas class="gm-canvas" aria-label="Playable side scrolling game. Arrow keys move. Space jumps."></canvas><div class="gm-transport"><button type="button" data-action="play">▶ Play</button><button type="button" data-action="restart">↺ Start over</button><button type="button" data-action="sound">♫ Sound on</button><button type="button" data-action="export">↓ Save game</button></div><p class="gm-status" role="status"></p><p class="gm-help">← → or A / D to move &nbsp;·&nbsp; SPACE to jump &nbsp;·&nbsp; ESC to pause<br>Collect the treasure, reach the goal. Jump on enemies to clear the way. Pits hurt.</p><p class="gm-note">The pixel art is drawn by the game itself from the AI's design, not generated as images.</p></div></div></section>`;
  const form = container.querySelector('form'), canvas = container.querySelector('canvas');
  const status = container.querySelector('.gm-status'), title = container.querySelector('.gm-title'), seedLabel = container.querySelector('.gm-seed'), makeButton = container.querySelector('.gm-generate');
  const transport = Array.from(container.querySelectorAll('[data-action]'));
  const screen = document.createElement('div'); screen.className = 'gm-screen'; canvas.replaceWith(screen); screen.append(canvas);
  const working = document.createElement('div'); working.className = 'gm-working'; working.hidden = true; working.setAttribute('aria-hidden', 'true'); working.innerHTML = '<span class="gm-working-wheel"></span><span class="gm-working-title">Building your cartridge</span><small class="gm-working-detail">Drawing the world · writing your tune</small>'; screen.append(working);
  let game, level, building = false, disposed = false, generation = 0, paintFrame, finishPaint, readyNote = '';
  function loadCartridge(cartridge, ticket, restored = false) {
    level = cartridge; title.textContent = level.title; seedLabel.textContent = `#${level.seed.toString(16).toUpperCase()}`;
    game = createGameRuntime(canvas, level, state => {
      if (disposed || ticket !== generation) return;
      status.textContent = state.status === 'ready' ? (restored ? 'Last cartridge restored. Press Play to begin again, or Save game to share it.' : `Cartridge ready${readyNote}. Press Play to begin, or Save game to share it.`) : state.status === 'won' ? 'Cartridge cleared! Make another for a new adventure.' : state.status === 'lost' ? 'Out of hearts. Start over and give it another go.' : `${state.score} of ${state.required} · ${state.lives} hearts · ${state.status}`;
      container.querySelector('[data-action="sound"]').textContent = state.muted ? '♫ Sound off' : '♫ Sound on';
    });
  }
  function showBusy(value, label = 'BUILDING…') { building = value; screen.setAttribute('aria-busy', String(value)); working.hidden = !value; makeButton.disabled = value; makeButton.textContent = value ? label : '✦  MAKE A CARTRIDGE'; for (const button of transport) button.disabled = value || !game; }
  function workingText(main, detail) { const a = working.querySelector?.('.gm-working-title'), b = working.querySelector?.('.gm-working-detail'); if (a) a.textContent = main; if (b) b.textContent = detail; }
  function allowPaint() { return new Promise(resolve => { finishPaint = resolve; paintFrame = requestAnimationFrame(() => { paintFrame = requestAnimationFrame(() => { finishPaint = null; resolve(); }); }); }); }
  async function make() {
    if (building || disposed) return;
    const ticket = ++generation;
    const words = Array.from(form.querySelectorAll('input:not([name="assetName"])'), input => input.value.trim());
    game?.dispose(); game = null; level = null;
    canvas.width = 800; canvas.height = 450; // Reset pixels immediately; never show the old cartridge while building.
    title.textContent = 'BUILDING YOUR NEXT ADVENTURE'; seedLabel.textContent = '';
    try {
      let recipe = null; readyNote = '';
      if (design) {
        status.textContent = 'Your local AI is designing this world from your answers…'; workingText('Designing your world', 'Your local AI is reading your answers'); showBusy(true, 'DESIGNING…');
        try { recipe = (await design(words))?.recipe || null; } catch (error) { readyNote = ` (quick design: ${error?.message || 'the AI designer was unavailable'})`; }
        if (disposed || ticket !== generation) return;
        if (recipe) readyNote = ' · designed by your local AI';
      } else showBusy(true);
      status.textContent = 'Building the level and soundtrack…'; workingText('Building your cartridge', 'Drawing the world · writing your tune');
      // Yield through a paint opportunity, with no invented wait or simulated progress.
      await allowPaint();
      if (disposed || ticket !== generation) return;
      const bytes = new Uint32Array(1); crypto.getRandomValues(bytes); loadCartridge(generateGame(words, bytes[0], recipe), ticket);
      report(`New cartridge ready: ${level.title}. ${level.story}`);
      try { await onCartridge(serializeCartridge(level)); } catch (error) { if (!disposed && ticket === generation) { status.textContent = 'Cartridge ready, but automatic saving failed. Use Save game to keep a copy.'; report(`Could not automatically save this cartridge: ${error.message || 'Please use Save game.'}`); } }
    } catch (error) {
      if (disposed || ticket !== generation) return;
      game?.dispose(); game = null; level = null; title.textContent = 'CARTRIDGE NOT BUILT'; status.textContent = `Could not build this cartridge. ${error.message || 'Please try again.'}`;
    } finally { if (!disposed && ticket === generation) showBusy(false); }
  }
  const submit = e => { e.preventDefault(); make(); }; form.addEventListener('submit', submit);
  const retainFocus = e => { if (e.target.closest('[data-action="sound"]')) e.preventDefault(); }; container.addEventListener('mousedown', retainFocus);
  const click = e => { if (building || disposed || !game || !level) return; const action = e.target.closest('[data-action]')?.dataset.action; if (action === 'play') game.start(); if (action === 'restart') game.restart(); if (action === 'sound') game.mute(); if (action === 'export') { const url = URL.createObjectURL(new Blob([exportGameHTML(level)], {type: 'text/html'})); const link = document.createElement('a'); link.href = url; link.download = `${String(level.title).replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim() || 'workshop-game'}.html`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); report('Game download started. Open the downloaded HTML file on another computer to play it offline.'); } }; container.addEventListener('click', click);
  const restored = restoreCartridge(savedCartridge); if (restored) { Array.from(form.querySelectorAll('input:not([name="assetName"])')).forEach((input, index) => input.value = restored.words[index]); loadCartridge(restored, generation, true); showBusy(false); report(`Restored your last cartridge: ${restored.title}. Its level and soundtrack are unchanged.`); } else make();
  return () => { disposed = true; generation++; cancelAnimationFrame(paintFrame); finishPaint?.(); finishPaint = null; game?.dispose(); form.removeEventListener('submit', submit); container.removeEventListener('click', click); container.removeEventListener('mousedown', retainFocus); container.innerHTML = ''; };
}
