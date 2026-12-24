// One Stroke, booth run: three fields of the day, three lines each, one upgrade between fields. A canvas for the field, HTML for the numbers.
import { big, escape, sound } from './kit.js';
import { baseStats, FIELD, forks, makeLevel, pathLength, resolve, spareLineBonus, trimPath, UPGRADES } from './logic.js';
import { BOOTH, levelRand, offersFor } from './booth.js';
import { replayLines } from './replay.js';

const COLOR = { orb: '#7dd3fc', gold: '#fbbf24', bomb: '#fb7185', mult: '#c4b5fd', skull: '#ef4444', line: '#ffffff', ink: '#38bdf8' };
const HINTS = ['Draw with a finger or a mouse. Let go.', 'A purple ring multiplies all that the line hits after it.', 'A skull cuts your line. A bomb blast destroys skulls.'];

/**
 * Starts one run. `onDone(total, detail)` gets the score at the end. `onActivity()` is called at each touch, for the idle clock.
 * Returns { unmount, state } — `state()` is for tests.
 */
export function mount(root, { day, onDone, onActivity = () => {}, replay = null }) {
  root.innerHTML = `<div class="game${replay ? ' replay' : ''}">
    <div class="hud"><div><span class="label">Field</span> <b data-level>1</b><span class="soft"> / ${BOOTH.levels}</span></div><div class="pips" data-strokes></div><div class="total"><span class="label">Score</span> <b data-score>0</b></div></div>
    <div class="clock"><div class="fill" data-clock></div></div>
    <div class="replay-info" data-replay-info hidden><div class="replay-caption" data-replay-caption></div><div class="replay-prompt">Touch to play</div></div>
    <div class="stage"><canvas></canvas><div class="overlay" data-overlay hidden></div></div>
    <p class="hint" data-hint></p>
  </div>`;
  const $ = (name) => root.querySelector(`[data-${name}]`);
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = '900 100px system-ui';
  const fieldBonusFontSize = 100 * (FIELD.w * 0.8) / ctx.measureText('FIELD ×2').width;
  const overlay = $('overlay');
  let scale = 1;
  let stats = baseStats();
  let level = 1;
  let items = [];
  let total = 0;
  let shownTotal = 0;
  let strokesLeft = 0;
  let mode = replay ? 'replay' : 'aim';
  let path = [];
  let drawing = false;
  let activePointerId = null;
  let run = null;
  const taken = [];
  const fieldScores = [];
  const fieldSpares = [];
  const fieldLines = Array.from({ length: BOOTH.levels }, () => []);
  let replayData = null;
  let replayIndex = 0;
  let replayTimer = 0;
  let aimLeft = BOOTH.aimSeconds;
  let aimEnds = 0; // A wall-clock deadline: slow frames on a busy booth PC must not slow the clock.
  let pickTimer = 0;
  let bonus = null;
  let frame = 0;
  let alive = true;
  const fx = { particles: [], texts: [], rings: [], shake: 0 };
  const effectSound = (name, ...args) => { if (!replay) sound[name](...args); };

  if (replay) replayData = replayLines(day, replay.lines, replay.spare);

  function resize() {
    const largePortrait = window.innerWidth >= 900 && window.innerHeight > window.innerWidth;
    const width = Math.min(root.clientWidth - 8, largePortrait ? 1200 : 900);
    const room = Math.max(260, window.innerHeight - (replay ? (largePortrait ? 330 : 250) : (largePortrait ? 280 : 190)));
    scale = Math.min(width / FIELD.w, room / FIELD.h);
    const ratio = window.devicePixelRatio || 1;
    canvas.style.width = `${FIELD.w * scale}px`;
    canvas.style.height = `${FIELD.h * scale}px`;
    canvas.width = Math.round(FIELD.w * scale * ratio);
    canvas.height = Math.round(FIELD.h * scale * ratio);
    ctx.setTransform(scale * ratio, 0, 0, scale * ratio, 0, 0);
  }

  function hud() {
    $('level').textContent = level;
    $('strokes').innerHTML = Array.from({ length: stats.strokes }, (_, index) => `<i class="${index < strokesLeft ? 'on' : ''}"></i>`).join('');
    $('score').textContent = big(shownTotal);
  }

  function setHint() {
    if (mode === 'bonus' || mode === 'shop' || mode === 'done') { $('hint').textContent = ''; return; }
    const gold = items.filter((item) => item.alive && item.kind === 'gold').length;
    const canSpare = strokesLeft < stats.strokes && strokesLeft >= 2 && gold > 0;
    $('hint').textContent = canSpare ? `${gold} gold left. Finish with a line to spare: field ×2` : HINTS[level - 1] ?? '';
  }

  function startLevel() {
    items = makeLevel(level, levelRand(day, level));
    items.forEach((item) => { item.shown = true; });
    fieldScores[level - 1] = 0;
    strokesLeft = stats.strokes;
    newAim();
    run = null;
    overlay.hidden = true;
    hud();
  }

  function newAim() {
    mode = 'aim';
    path = [];
    aimLeft = BOOTH.aimSeconds;
    aimEnds = performance.now() + BOOTH.aimSeconds * 1000;
    setHint();
  }

  // ---- Effects. ----
  const burst = (x, y, color, count = 8, speed = 70, size = 1) => {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const pace = speed * (0.4 + Math.random());
      fx.particles.push({ x, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace, life: 0.5 + Math.random() * 0.3, color, size: (1.5 + Math.random() * 2) * size });
    }
  };
  const float = (x, y, text, color, size = 12) => fx.texts.push({ x, y, text, color, size, life: 0.9 });
  const ring = (x, y, max, color) => fx.rings.push({ x, y, r: 4, max, life: 0.45, color });

  function fire(event) {
    const item = items[event.id];
    item.shown = false;
    if (event.type === 'collect') {
      burst(item.x, item.y, COLOR[item.kind], item.kind === 'gold' ? 14 : 7);
      float(item.x, item.y - 8, `+${big(event.gain)}`, COLOR[item.kind], item.kind === 'gold' || event.gain >= 10 ? 15 : 11);
      effectSound('step', event.hits);
      run.total += event.gain;
    } else if (event.type === 'mult') {
      ring(item.x, item.y, 60, COLOR.mult);
      float(item.x, item.y - 14, `×${event.mult}`, COLOR.mult, 20);
      effectSound('tone', 660, 0.18, 'square', 0.08);
      effectSound('tone', 990, 0.22, 'square', 0.06, 0.07);
      run.mult = event.mult;
    } else if (event.type === 'boom') {
      ring(item.x, item.y, event.radius, COLOR.bomb);
      burst(item.x, item.y, COLOR.bomb, 22, 150);
      fx.shake = 7;
      effectSound('noise', 0.3, 0.2);
    } else if (event.type === 'crush' || event.type === 'shield') {
      burst(item.x, item.y, '#94a3b8', 10);
      if (event.type === 'shield') float(item.x, item.y - 12, 'blocked', '#94a3b8', 11);
    } else if (event.type === 'skull') {
      ring(item.x, item.y, 44, COLOR.skull);
      burst(item.x, item.y, COLOR.skull, 18, 110);
      float(item.x, item.y - 14, 'line cut', COLOR.skull, 14);
      fx.shake = 9;
      effectSound('lose');
    }
  }

  function pointAt(line, far) {
    let left = far;
    for (let index = 1; index < line.length; index += 1) {
      const length = Math.hypot(line[index].x - line[index - 1].x, line[index].y - line[index - 1].y);
      if (left <= length) { const share = length ? left / length : 0; return { x: line[index - 1].x + (line[index].x - line[index - 1].x) * share, y: line[index - 1].y + (line[index].y - line[index - 1].y) * share }; }
      left -= length;
    }
    return line[line.length - 1];
  }

  function commitLine() {
    if (mode !== 'aim') return;
    path = trimPath(path, stats.ink);
    if (pathLength(path) < 24) { path = []; return; }
    path = path.map((point) => ({ x: Math.round(point.x), y: Math.round(point.y) }));
    fieldLines[level - 1].push(path.map((point) => ({ ...point })));
    mode = 'run';
    strokesLeft -= 1;
    const result = resolve(items, path, stats);
    const branches = forks(path, stats);
    const end = result.stopped ?? result.length + (branches.length ? 60 * stats.fork : 0);
    run = { result, branches, gone: 0, next: 0, end, total: 0, mult: 1, speed: Math.max(400, stats.ink / 1.3) };
    hud();
  }

  function release(event) {
    if (event.pointerId !== activePointerId) return;
    drawing = false;
    activePointerId = null;
    commitLine();
  }

  function cancel(event) {
    if (event.pointerId !== activePointerId) return;
    drawing = false;
    activePointerId = null;
    path = [];
  }

  /** The aim clock ran out: the line is lost. A line that is half drawn still fires, so a slow hand is not punished twice. */
  function timeUp() {
    const pointerId = activePointerId;
    const finishDrawnLine = drawing && pathLength(path) >= 24;
    drawing = false;
    activePointerId = null;
    if (pointerId !== null && canvas.hasPointerCapture?.(pointerId)) canvas.releasePointerCapture(pointerId);
    if (finishDrawnLine) { commitLine(); return; }
    path = [];
    strokesLeft -= 1;
    float(FIELD.w / 2, FIELD.h / 2, 'too slow: line lost', COLOR.bomb, 16);
    effectSound('lose');
    hud();
    afterLine();
  }

  function finishRun() {
    const from = total;
    total += run.result.total;
    fieldScores[level - 1] += run.result.total;
    if (replay) {
      shownTotal = total;
      hud();
      path = [];
      run = null;
      mode = 'replay';
      replayIndex += 1;
      if (replayIndex >= replayData.lines.length && replayData.bonus > 0) startBonus(replayData.bonus, replayData.spare, true);
      else replayTimer = setTimeout(() => { if (alive) replayIndex >= replayData.lines.length ? resetReplay() : playReplayLine(); }, 500);
      return;
    }
    const started = performance.now();
    const length = Math.min(900, 250 + run.result.total * 6);
    mode = 'tally';
    const tick = () => {
      if (!alive) return;
      const share = Math.min(1, (performance.now() - started) / length);
      shownTotal = Math.round(from + (total - from) * share);
      hud();
      if (share < 1) { requestAnimationFrame(tick); return; }
      path = [];
      run = null;
      afterLine();
    };
    tick();
  }

  function startBonus(points, spare, replaying = false) {
    const from = shownTotal;
    const fromField = fieldScores[level - 1];
    total += points;
    fieldScores[level - 1] += points;
    shownTotal = from;
    strokesLeft = spare;
    bonus = { started: performance.now(), duration: 1700, from, to: total, fromField, toField: fieldScores[level - 1], spare, replaying, landed: false, scored: false };
    mode = 'bonus';
    setHint();
    fx.texts = [];
    fx.rings = [];
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) fx.shake = 0;
    burst(FIELD.w / 2, FIELD.h / 2, COLOR.gold, 90, 420, 2.5);
    ring(FIELD.w / 2, FIELD.h / 2, 170, COLOR.gold);
    effectSound('tone', 520, 0.22, 'sine', 0.08);
    effectSound('tone', 780, 0.3, 'sine', 0.07, 0.16);
    hud();
  }

  function afterLine() {
    const points = spareLineBonus(items, strokesLeft, fieldScores[level - 1]);
    if (points > 0) { startBonus(points, strokesLeft); return; }
    advanceAfterLine();
  }

  function advanceAfterLine(skipWin = false, fieldEnded = false) {
    const left = items.some((item) => item.alive && (item.kind === 'orb' || item.kind === 'gold'));
    if (strokesLeft > 0 && left && !fieldEnded) { newAim(); return; }
    if (level === 1) fieldSpares[0] = strokesLeft;
    if (level >= BOOTH.levels) { done(skipWin); return; }
    shop(skipWin);
  }

  function shop(skipWin = false) {
    mode = 'shop';
    setHint();
    if (!skipWin) effectSound('win');
    const offers = offersFor(day, level, taken);
    overlay.hidden = false;
    overlay.innerHTML = `<div class="panel"><p class="label">Field ${level} · ${big(fieldScores[level - 1])} points</p><h2>Take one</h2><div class="cards">${offers.map((upgrade) => `<button class="card-pick" data-up="${upgrade.id}"><b>${escape(upgrade.name)}</b><span>${escape(upgrade.text)}</span></button>`).join('')}</div><div class="clock"><div class="fill" data-pick-clock></div></div></div>`;
    const take = (id) => {
      if (mode !== 'shop') return;
      clearInterval(pickTimer);
      const upgrade = UPGRADES.find((item) => item.id === id);
      upgrade.apply(stats);
      taken.push(upgrade.id);
      effectSound('click');
      level += 1;
      startLevel();
    };
    overlay.querySelectorAll('[data-up]').forEach((button) => button.addEventListener('click', () => { onActivity(); take(button.dataset.up); }));
    const started = performance.now();
    const bar = overlay.querySelector('[data-pick-clock]');
    pickTimer = setInterval(() => {
      const left = 1 - (performance.now() - started) / (BOOTH.pickSeconds * 1000);
      bar.style.width = `${Math.max(0, left) * 100}%`;
      if (left <= 0) take(offers[0].id);
    }, 100);
  }

  function done(skipWin = false) {
    mode = 'done';
    setHint();
    if (!skipWin) effectSound('win');
    onDone(total, { fields: [...fieldScores], upgrades: [...taken], spare: fieldSpares[0] ?? 0, lines: fieldLines.map((lines) => lines.map((line) => line.map((point) => ({ ...point })))) });
  }

  function playReplayLine() {
    const saved = replayData.lines[replayIndex];
    path = saved.path.map((point) => ({ ...point }));
    strokesLeft = Math.min(stats.strokes, replayData.lines.length - replayIndex + replayData.spare);
    mode = 'run';
    run = { result: saved.result, branches: [], gone: 0, next: 0, end: saved.result.stopped ?? saved.result.length, total: 0, mult: 1, speed: Math.max(400, stats.ink / 1.3) };
    hud();
  }

  function resetReplay() {
    replayData = replayLines(day, replay.lines, replay.spare);
    items = replayData.items;
    items.forEach((item) => { item.shown = true; });
    stats = baseStats();
    level = 1;
    total = 0;
    shownTotal = 0;
    strokesLeft = stats.strokes;
    fieldScores[0] = 0;
    fieldSpares[0] = 0;
    replayIndex = 0;
    bonus = null;
    fx.particles = [];
    fx.texts = [];
    fx.rings = [];
    setHint();
    hud();
    if (replayData.lines.length) playReplayLine();
    else {
      mode = 'replay';
      replayTimer = setTimeout(() => { if (alive) resetReplay(); }, 1000);
    }
  }

  // ---- Drawing of the field. ----
  function stroke(line, width, color, alpha = 1) {
    if (line.length < 2) return;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(line[0].x, line[0].y);
    for (let index = 1; index < line.length; index += 1) ctx.lineTo(line[index].x, line[index].y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawItem(item, time) {
    ctx.save();
    ctx.translate(item.x, item.y);
    if (item.kind === 'orb' || item.kind === 'gold') {
      ctx.shadowColor = COLOR[item.kind];
      ctx.shadowBlur = item.kind === 'gold' ? 12 : 6;
      ctx.fillStyle = COLOR[item.kind];
      ctx.beginPath(); ctx.arc(0, 0, item.r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.beginPath(); ctx.arc(-item.r * 0.3, -item.r * 0.3, item.r * 0.3, 0, Math.PI * 2); ctx.fill();
    } else if (item.kind === 'bomb') {
      const pulse = 1 + Math.sin(time * 5 + item.id) * 0.08;
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = COLOR.bomb;
      ctx.beginPath(); ctx.arc(0, 0, stats.blast, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = COLOR.bomb;
      ctx.beginPath(); ctx.arc(0, 0, item.r * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let ray = 0; ray < 4; ray += 1) { const angle = (ray * Math.PI) / 4; ctx.moveTo(Math.cos(angle) * 4.5, Math.sin(angle) * 4.5); ctx.lineTo(-Math.cos(angle) * 4.5, -Math.sin(angle) * 4.5); }
      ctx.stroke();
    } else if (item.kind === 'mult') {
      ctx.strokeStyle = COLOR.mult; ctx.lineWidth = 2.5;
      ctx.shadowColor = COLOR.mult; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(0, 0, item.r + Math.sin(time * 3 + item.id) * 1.2, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = COLOR.mult; ctx.font = '800 10px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`×${stats.multPower}`, 0, 0.5);
    } else {
      ctx.fillStyle = '#1e1b2e';
      ctx.strokeStyle = COLOR.skull; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, item.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-3.5, -3.5); ctx.lineTo(3.5, 3.5); ctx.moveTo(3.5, -3.5); ctx.lineTo(-3.5, 3.5); ctx.stroke();
    }
    ctx.restore();
  }

  function drawEffects(step) {
    for (const item of fx.rings) { item.life -= step; item.r += (item.max - item.r) * Math.min(1, step * 12); ctx.globalAlpha = Math.max(0, item.life / 0.45); ctx.strokeStyle = item.color; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2); ctx.stroke(); }
    for (const item of fx.particles) { item.life -= step; item.x += item.vx * step; item.y += item.vy * step; item.vx *= 0.94; item.vy *= 0.94; ctx.globalAlpha = Math.max(0, item.life * 2); ctx.fillStyle = item.color; ctx.fillRect(item.x - item.size / 2, item.y - item.size / 2, item.size, item.size); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const item of fx.texts) { item.life -= step; item.y -= 26 * step; ctx.globalAlpha = Math.max(0, Math.min(1, item.life * 2)); ctx.font = `800 ${item.size}px system-ui`; ctx.lineWidth = 3; ctx.strokeStyle = '#0d1120'; ctx.strokeText(item.text, item.x, item.y); ctx.fillStyle = item.color; ctx.fillText(item.text, item.x, item.y); }
    ctx.globalAlpha = 1;
    fx.rings = fx.rings.filter((item) => item.life > 0);
    fx.particles = fx.particles.filter((item) => item.life > 0);
    fx.texts = fx.texts.filter((item) => item.life > 0);
  }

  function drawBonus(now, step) {
    const elapsed = now - bonus.started;
    const center = FIELD.w / 2;
    const clamp = (value) => Math.max(0, Math.min(1, value));
    const easeOut = (value) => 1 - (1 - value) ** 3;
    const back = (value) => { const curve = 2.7; return 1 + (curve + 1) * (value - 1) ** 3 + curve * (value - 1) ** 2; };

    ctx.save();
    ctx.fillStyle = 'rgba(13,17,32,.85)';
    ctx.fillRect(-20, -20, FIELD.w + 40, FIELD.h + 40);
    const glowAlpha = clamp((elapsed - 350) / 150);
    if (glowAlpha > 0) {
      const glow = ctx.createRadialGradient(center, 280, 0, center, 280, 230);
      glow.addColorStop(0, 'rgba(251,191,36,.28)');
      glow.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.globalAlpha = glowAlpha;
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, FIELD.w, FIELD.h);
      ctx.globalAlpha = 1;
    }
    drawEffects(step);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0d1120';
    const drawText = (text, y, font, color, scale = 1, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(center, y);
      ctx.scale(scale, scale);
      ctx.font = font;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = color;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    };

    const titleScale = 0.7 + 0.3 * easeOut(clamp(elapsed / 150));
    drawText('ALL GOLD!', 130, '900 40px system-ui', COLOR.gold, titleScale);
    const spareText = `${bonus.spare} ${bonus.spare === 1 ? 'line' : 'lines'} to spare`;
    drawText(spareText, 178, '800 22px system-ui', '#fff', 1, clamp((elapsed - 150) / 100));

    if (elapsed >= 350) {
      const fieldProgress = clamp((elapsed - 350) / 250);
      const fieldScale = 0.3 + 0.7 * back(fieldProgress);
      ctx.font = `900 ${fieldBonusFontSize}px system-ui`;
      drawText('FIELD ×2', 262, `900 ${fieldBonusFontSize}px system-ui`, COLOR.gold, fieldScale);

      const countProgress = clamp((elapsed - 500) / 500);
      const countShare = 1 - (1 - countProgress) ** 3;
      const fieldScore = Math.round(bonus.fromField + (bonus.toField - bonus.fromField) * countShare);
      const scoreText = big(fieldScore);
      ctx.font = '900 56px system-ui';
      const scoreWidth = ctx.measureText(scoreText).width;
      const scoreFontSize = scoreWidth > FIELD.w * 0.85 ? 56 * FIELD.w * 0.85 / scoreWidth : 56;
      const popProgress = clamp((elapsed - 1000) / 150);
      const scoreScale = 1 + 0.15 * Math.sin(Math.PI * popProgress);
      drawText(scoreText, 350, `900 ${scoreFontSize}px system-ui`, '#fff', scoreScale);
    }
    ctx.restore();
  }

  let last = performance.now();
  function loop(now) {
    if (!alive) return;
    const step = Math.min(0.05, (now - last) / 1000);
    last = now;
    const time = now / 1000;

    if (mode === 'aim') {
      aimLeft = (aimEnds - now) / 1000;
      $('clock').style.width = `${Math.max(0, aimLeft / BOOTH.aimSeconds) * 100}%`;
      $('clock').classList.toggle('low', aimLeft < 4);
      if (aimLeft <= 0) timeUp();
    } else if (mode !== 'shop') {
      $('clock').style.width = '0%';
    }

    if (mode === 'run' && run) {
      run.gone = Math.min(run.end, run.gone + run.speed * step);
      const events = run.result.events;
      while (run.next < events.length && events[run.next].at <= run.gone + 0.01) { fire(events[run.next]); run.next += 1; }
      if (run.gone >= run.end && run.next >= events.length) finishRun();
    }
    if (mode === 'bonus' && bonus) {
      const elapsed = now - bonus.started;
      const countProgress = Math.max(0, Math.min(1, (elapsed - 500) / 500));
      const countShare = 1 - (1 - countProgress) ** 3;
      shownTotal = Math.round(bonus.from + (bonus.to - bonus.from) * countShare);
      hud();
      if (elapsed >= 500 && !bonus.landed) {
        bonus.landed = true;
        if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) fx.shake = 8;
        effectSound('tone', 880, 0.22, 'sine', 0.09);
      }
      if (elapsed >= 1000 && !bonus.scored) {
        bonus.scored = true;
        burst(FIELD.w / 2, 350, COLOR.gold, 90, 420, 2.5);
        ring(FIELD.w / 2, 350, 150, COLOR.gold);
        effectSound('tone', 1040, 0.22, 'sine', 0.1);
      }
      if (elapsed >= bonus.duration) {
        const replaying = bonus.replaying;
        bonus = null;
        shownTotal = total;
        hud();
        if (replaying) {
          mode = 'replay';
          replayTimer = setTimeout(() => { if (alive) resetReplay(); }, 500);
        } else advanceAfterLine(true, true);
      }
    }

    ctx.save();
    ctx.fillStyle = '#0d1120';
    ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    if (fx.shake > 0.2) { ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake); fx.shake *= 0.86; }
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    for (let x = 20; x < FIELD.w; x += 20) for (let y = 20; y < FIELD.h; y += 20) ctx.fillRect(x, y, 1, 1);
    for (const item of items) if (item.shown) drawItem(item, time);

    const line = mode === 'aim' ? trimPath(path, stats.ink) : path;
    if (line.length > 1) {
      stroke(line, stats.reach * 2, COLOR.ink, mode === 'aim' ? 0.16 : 0.07);
      stroke(line, 2, mode === 'aim' ? COLOR.line : 'rgba(255,255,255,.3)');
    }
    if (run) {
      const main = Math.min(run.gone, run.result.length);
      const done = [];
      let left = main;
      for (let index = 0; index < path.length && left >= 0; index += 1) {
        if (index === 0) { done.push(path[0]); continue; }
        const length = Math.hypot(path[index].x - path[index - 1].x, path[index].y - path[index - 1].y);
        if (left >= length) { done.push(path[index]); left -= length; } else { done.push(pointAt([path[index - 1], path[index]], left)); left = -1; }
      }
      stroke(done, 3, COLOR.gold);
      const heads = run.gone > run.result.length && run.branches.length ? run.branches.map((branch) => pointAt(branch, run.gone - run.result.length)) : [pointAt(path, main)];
      if (run.gone > run.result.length) for (const branch of run.branches) stroke([branch[0], pointAt(branch, run.gone - run.result.length)], 3, COLOR.gold);
      if (run.result.stopped === null || run.gone < run.end) {
        for (const head of heads) {
          ctx.shadowColor = '#fff'; ctx.shadowBlur = 16;
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(head.x, head.y, 4.5, 0, Math.PI * 2); ctx.fill();
          ctx.shadowBlur = 0;
          if (Math.random() < 0.6) fx.particles.push({ x: head.x, y: head.y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0.3, color: COLOR.gold, size: 1.5 });
        }
      }
    }

    if (mode === 'bonus' && bonus) drawBonus(now, step);
    else drawEffects(step);

    // The ink that is left, and the total of the line that runs.
    if (mode === 'aim') {
      const used = Math.min(1, pathLength(path) / stats.ink);
      ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(12, 10, FIELD.w - 24, 4);
      ctx.fillStyle = used > 0.85 ? COLOR.bomb : COLOR.ink; ctx.fillRect(12, 10, (FIELD.w - 24) * (1 - used), 4);
    } else if (run) {
      ctx.font = '800 22px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0d1120'; ctx.lineWidth = 4;
      const label = `+${big(run.total)}${run.mult > 1 ? `  ×${run.mult}` : ''}`;
      ctx.strokeText(label, FIELD.w / 2, 22); ctx.fillText(label, FIELD.w / 2, 22);
    }
    ctx.restore();
    frame = requestAnimationFrame(loop);
  }

  const toField = (event) => { const box = canvas.getBoundingClientRect(); return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale }; };
  const down = (event) => {
    if (mode !== 'aim' || activePointerId !== null) return;
    onActivity();
    event.preventDefault();
    effectSound('click');
    activePointerId = event.pointerId;
    drawing = true;
    path = [toField(event)];
    canvas.setPointerCapture?.(event.pointerId);
  };
  const move = (event) => {
    if (!drawing || event.pointerId !== activePointerId || mode !== 'aim') return;
    onActivity();
    const point = toField(event);
    const tail = path[path.length - 1];
    if (Math.hypot(point.x - tail.x, point.y - tail.y) < 2.5) return;
    if (pathLength(path) < stats.ink) path.push(point);
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  window.addEventListener('resize', resize);

  function unmount() { alive = false; cancelAnimationFrame(frame); clearInterval(pickTimer); clearTimeout(replayTimer); window.removeEventListener('resize', resize); }

  resize();
  if (replay) {
    const caption = $('replay-caption');
    const best = replay.demo ? `DEMO · ${big(replay.score)} points` : `Today's best: ${replay.name} · ${big(replay.score)} points`;
    caption.textContent = `${best}\nReplay of field 1: ${big(replayData.total)} points`;
    $('replay-info').hidden = false;
    resetReplay();
  } else startLevel();
  frame = requestAnimationFrame(loop);
  /** For the test robot: the gold that is left, nearest first, as shares of the field. */
  function targets() {
    const left = items.filter((item) => item.alive && (item.kind === 'gold' || item.kind === 'mult'));
    const order = [];
    let here = left.shift();
    while (here) {
      order.push({ x: here.x / FIELD.w, y: here.y / FIELD.h });
      left.sort((a, b) => Math.hypot(a.x - here.x, a.y - here.y) - Math.hypot(b.x - here.x, b.y - here.y));
      here = left.shift();
    }
    return order.length > 1 ? order : [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }];
  }

  return { unmount, targets, state: () => ({ mode: replay ? 'replay' : mode, level, total, fields: [...fieldScores], strokesLeft, goldLeft: items.filter((item) => item.alive && item.kind === 'gold').length, linesUsed: fieldLines[level - 1].length, aimLeft, taken: [...taken], path: path.map(({ x, y }) => ({ x, y })) }) };
}
