// Neon Snake — Futuristic & Polished
// Features:
// - Smooth bezier snake with layered neon glow
// - Animated food, improved particle bursts
// - Settings (Sound, Particles) stored in localStorage
// - Robust resize and game-state handling
// - Touch/keyboard support, pause/restart, difficulty
// - AudioContext created on first user gesture
// Author: Refined Copilot-based implementation

(() => {
  // ---- DOM refs ----
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });

  const scoreEl = document.getElementById('score');
  const highEl = document.getElementById('highscore');
  const speedValueEl = document.getElementById('speed-value');
  const finalScoreEl = document.getElementById('final-score');
  const finalHighEl = document.getElementById('final-high');

  const startScreen = document.getElementById('start-screen');
  const howtoScreen = document.getElementById('howto-screen');
  const gameoverScreen = document.getElementById('gameover-screen');

  const playBtn = document.getElementById('play-btn');
  const howtoBtn = document.getElementById('howto-btn');
  const howtoClose = document.getElementById('howto-close');
  const pauseBtn = document.getElementById('pause-btn');
  const restartBtn = document.getElementById('restart-btn');
  const restartFromOver = document.getElementById('restart-from-over');
  const backToMenu = document.getElementById('back-to-menu');
  const diffButtons = document.querySelectorAll('.diff-btn');

  const touchControls = document.getElementById('touch-controls');
  const toggleSound = document.getElementById('toggle-sound');
  const toggleParticles = document.getElementById('toggle-particles');

  // ---- constants & defaults ----
  const HIGH_KEY = 'neon_snake_high_v2';
  const SETTINGS_KEY = 'neon_snake_settings_v1';
  const DIFF = {
    easy: { interval: 160, label: 'Easy' },
    medium: { interval: 110, label: 'Medium' },
    hard: { interval: 74, label: 'Hard' }
  };

  const COLORS = {
    bg: '#04040b',
    snake1: '#00f0ff',
    snake2: '#a14bff',
    food: '#ff6fbf',
    foodGlow: '#ff9bd6',
    particle: '#a14bff'
  };

  // ---- dynamic state ----
  let dpr = Math.max(1, window.devicePixelRatio || 1);
  let gridW = 32, gridH = 20;
  let cellSize = 22;
  let offsetX = 0, offsetY = 0;

  let snake = [];            // {x,y}
  let prevPositions = [];    // for interpolation
  let dir = { x: 1, y: 0 };
  let nextDir = { x: 1, y: 0 };
  let food = null;
  let particles = [];

  let score = 0;
  let highScore = 0;
  let running = false;
  let paused = false;
  let gameOver = false;

  let stepInterval = DIFF.medium.interval;
  let difficulty = 'medium';

  let lastTime = 0;
  let accumulator = 0;
  let rafId = null;

  // Audio
  let audioCtx = null;
  let soundEnabled = true;
  let particlesEnabled = true;

  // ---- init ----
  function init() {
    // load settings
    const settings = safeParse(localStorage.getItem(SETTINGS_KEY)) || {};
    soundEnabled = settings.sound !== false; // default true
    particlesEnabled = settings.particles !== false;
    toggleSound.checked = !!soundEnabled;
    toggleParticles.checked = !!particlesEnabled;

    // high score
    highScore = safeNumber(localStorage.getItem(HIGH_KEY), 0);
    highEl.textContent = highScore;

    // bind UI
    playBtn.addEventListener('click', onPlayClicked);
    howtoBtn.addEventListener('click', () => showHowTo(true));
    howtoClose.addEventListener('click', () => showHowTo(false));
    pauseBtn.addEventListener('click', togglePause);
    restartBtn.addEventListener('click', startGame);
    restartFromOver.addEventListener('click', startGame);
    backToMenu.addEventListener('click', () => { showStart(true); stopLoop(); });

    diffButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        diffButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        difficulty = btn.dataset.diff;
        applyDifficulty();
      });
    });

    toggleSound.addEventListener('change', () => {
      soundEnabled = !!toggleSound.checked;
      saveSettings();
    });
    toggleParticles.addEventListener('change', () => {
      particlesEnabled = !!toggleParticles.checked;
      saveSettings();
    });

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);

    // pointer for touch controls
    touchControls.addEventListener('pointerdown', onPointerDown);
    touchControls.addEventListener('pointerup', onPointerUp);
    touchControls.addEventListener('pointercancel', onPointerUp);
    touchControls.addEventListener('pointerleave', onPointerUp);

    // prepare canvas sizing
    onResize();

    // show start
    showStart(true);
    applyDifficulty();
  }

  function safeParse(v) {
    try { return JSON.parse(v); } catch (e) { return null; }
  }
  function safeNumber(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ sound: !!soundEnabled, particles: !!particlesEnabled })); } catch (e) {}
  }

  // ---- UI functions ----
  function showStart(visible) {
    startScreen.classList.toggle('visible', visible);
    gameoverScreen.classList.remove('visible');
    howtoScreen.classList.remove('visible');
  }
  function showHowTo(visible) {
    howtoScreen.classList.toggle('visible', visible);
  }
  function showGameOver() {
    gameoverScreen.classList.add('visible');
    startScreen.classList.remove('visible');
    finalScoreEl.textContent = score;
    finalHighEl.textContent = highScore;
  }

  function applyDifficulty() {
    const d = DIFF[difficulty] || DIFF.medium;
    stepInterval = d.interval;
    speedValueEl.textContent = d.label;
  }

  // ---- Audio creation on first gesture ----
  function onPlayClicked() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
    }
    // small visual feedback for Play
    playBtn.classList.remove('pulse');
    // start
    startGame();
  }

  // ---- Resize & grid recompute ----
  function onResize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.max(320, Math.floor(rect.width * dpr));
    canvas.height = Math.max(200, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const availableW = rect.width;
    const availableH = rect.height;
    const targetCell = Math.max(12, Math.min(40, Math.round(Math.min(availableW / 28, availableH / 18))));
    cellSize = targetCell;

    gridW = Math.max(12, Math.floor(availableW / cellSize));
    gridH = Math.max(12, Math.floor(availableH / cellSize));

    const gridPixelW = gridW * cellSize;
    const gridPixelH = gridH * cellSize;
    offsetX = Math.round((rect.width - gridPixelW) / 2);
    offsetY = Math.round((rect.height - gridPixelH) / 2);

    // clamp snake positions to new grid
    if (snake && snake.length) clampSnakeToGrid();
    draw(0);
  }

  function clampSnakeToGrid() {
    let changed = false;
    for (let s of snake) {
      const nx = Math.max(0, Math.min(gridW - 1, s.x));
      const ny = Math.max(0, Math.min(gridH - 1, s.y));
      if (nx !== s.x || ny !== s.y) {
        changed = true;
        s.x = nx; s.y = ny;
      }
    }
    if (changed) prevPositions = snake.map(p => ({ ...p }));
    if (food && (food.x < 0 || food.x >= gridW || food.y < 0 || food.y >= gridH)) spawnFood();
  }

  // ---- Lifecycle: start / stop / reset ----
  function startGame() {
    resetGame();
    showStart(false);
    gameoverScreen.classList.remove('visible');
    running = true; paused = false; gameOver = false;
    lastTime = performance.now();
    accumulator = 0;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  function resetGame() {
    snake = [];
    const sx = Math.floor(gridW / 2), sy = Math.floor(gridH / 2);
    const startLen = Math.max(3, Math.floor(Math.min(gridW, gridH) / 6));
    for (let i = startLen - 1; i >= 0; i--) snake.push({ x: sx - i, y: sy });
    prevPositions = snake.map(p => ({ ...p }));
    dir = { x: 1, y: 0 }; nextDir = { ...dir };
    spawnFood();
    particles = [];
    score = 0; scoreEl.textContent = score;
    highScore = safeNumber(localStorage.getItem(HIGH_KEY), 0);
    highEl.textContent = highScore;
    applyDifficulty();
  }

  // ---- Main loop ----
  function loop(time) {
    rafId = requestAnimationFrame(loop);
    if (!running) return;
    let dt = time - lastTime;
    if (dt > 240) dt = 240;
    lastTime = time;

    if (!paused && !gameOver) {
      accumulator += dt;
      while (accumulator >= stepInterval) {
        prevPositions = snake.map(p => ({ ...p }));
        step();
        accumulator -= stepInterval;
      }
      updateParticles(dt);
      draw(Math.min(1, accumulator / stepInterval));
    } else {
      updateParticles(dt);
      draw(0);
    }
  }

  // ---- Mechanics ----
  function step() {
    if (Math.abs(nextDir.x) !== Math.abs(dir.x) || Math.abs(nextDir.y) !== Math.abs(dir.y)) dir = { ...nextDir };

    const head = { x: snake[snake.length - 1].x + dir.x, y: snake[snake.length - 1].y + dir.y };

    // wall hit
    if (head.x < 0 || head.x >= gridW || head.y < 0 || head.y >= gridH) {
      triggerGameOver(); return;
    }
    // self hit
    for (let s of snake) if (s.x === head.x && s.y === head.y) { triggerGameOver(); return; }

    snake.push(head);
    if (food && head.x === food.x && head.y === food.y) {
      score += 1; scoreEl.textContent = score;
      spawnFood();
      if (particlesEnabled) createEatParticles(head.x + 0.5, head.y + 0.5);
      if (soundEnabled) playEatSound();
    } else {
      snake.shift();
    }
  }

  function spawnFood() {
    const occupied = new Set(snake.map(p => `${p.x},${p.y}`));
    let tries = 0;
    let fx, fy;
    do {
      fx = Math.floor(Math.random() * gridW);
      fy = Math.floor(Math.random() * gridH);
      tries++; if (tries > 1500) break;
    } while (occupied.has(`${fx},${fy}`));
    food = { x: fx, y: fy, born: performance.now() };
  }

  function triggerGameOver() {
    gameOver = true; running = false;
    if (score > highScore) {
      highScore = score;
      try { localStorage.setItem(HIGH_KEY, highScore); } catch (e) {}
      highEl.textContent = highScore;
    }
    if (soundEnabled) playGameOverSound();
    setTimeout(() => showGameOver(), 380);
  }

  // ---- Input ----
  function onKeyDown(e) {
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();
      handleKey(e.key);
    } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') togglePause();
    else if (e.key === 'r' || e.key === 'R') startGame();
  }
  function handleKey(key) {
    if (key === 'ArrowUp') handleDirectionInput('up');
    if (key === 'ArrowDown') handleDirectionInput('down');
    if (key === 'ArrowLeft') handleDirectionInput('left');
    if (key === 'ArrowRight') handleDirectionInput('right');
  }
  function handleDirectionInput(dirStr) {
    const map = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
    const newDir = map[dirStr];
    if ((newDir.x === -dir.x && newDir.y === -dir.y) && snake.length > 1) return;
    nextDir = newDir;
  }

  // pointer/touch for on-screen buttons (hold to repeat)
  let activePointer = null;
  function onPointerDown(e) {
    const btn = e.target.closest('[data-dir], #touch-pause, #touch-restart');
    if (!btn) return;
    e.preventDefault();
    activePointer = btn;
    btn.classList.add('active');
    const dir = btn.dataset?.dir;
    if (dir) {
      handleDirectionInput(dir);
      activePointer._repeat = setInterval(() => handleDirectionInput(dir), 120);
    } else if (btn.id === 'touch-pause') togglePause();
    else if (btn.id === 'touch-restart') startGame();
  }
  function onPointerUp(e) {
    if (!activePointer) return;
    activePointer.classList.remove('active');
    if (activePointer._repeat) { clearInterval(activePointer._repeat); activePointer._repeat = null; }
    activePointer = null;
  }

  function togglePause() {
    if (gameOver) return;
    paused = !paused;
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    if (!paused && !running) {
      running = true; lastTime = performance.now(); accumulator = 0; rafId = requestAnimationFrame(loop);
    }
  }

  // ---- Rendering ----
  function draw(t = 0) {
    const vw = canvas.clientWidth, vh = canvas.clientHeight;
    ctx.fillStyle = COLORS.bg; ctx.fillRect(0, 0, vw, vh);

    const gridPixelW = gridW * cellSize, gridPixelH = gridH * cellSize;
    offsetX = Math.round((vw - gridPixelW) / 2); offsetY = Math.round((vh - gridPixelH) / 2);

    // ambient panel
    ctx.save();
    const bgGrad = ctx.createLinearGradient(offsetX, offsetY, offsetX + gridPixelW, offsetY + gridPixelH);
    bgGrad.addColorStop(0, 'rgba(255,255,255,0.006)');
    bgGrad.addColorStop(1, 'rgba(255,255,255,0.000)');
    ctx.fillStyle = bgGrad;
    roundRect(ctx, offsetX - 8, offsetY - 8, gridPixelW + 16, gridPixelH + 16, 18);
    ctx.fill();
    ctx.restore();

    drawSubtlePattern(offsetX, offsetY, gridPixelW, gridPixelH);
    if (food) drawFood(food, t);
    drawSnake(t);
    if (particlesEnabled) drawParticles();
    // border
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(161,75,255,0.06)';
    ctx.lineWidth = 2;
    roundRect(ctx, offsetX, offsetY, gridPixelW, gridPixelH, 14);
    ctx.stroke();
    ctx.restore();
  }

  function drawSubtlePattern(x, y, w, h) {
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = 'rgba(255,255,255,0.01)';
    ctx.fillRect(x, y, w, h);
    // faint diagonal texture
    ctx.strokeStyle = 'rgba(255,255,255,0.007)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = Math.max(12, cellSize);
    for (let px = -h; px < w + h; px += step) {
      ctx.moveTo(x + px, y);
      ctx.lineTo(x + px + h, y + h);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawFood(f, t) {
    const tt = performance.now() / 240;
    const pulse = 0.9 + 0.18 * Math.sin(tt + (f.x + f.y));
    const cx = offsetX + (f.x + 0.5) * cellSize;
    const cy = offsetY + (f.y + 0.5) * cellSize;
    const r = (cellSize * 0.44) * pulse;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 3.2);
    g.addColorStop(0, hexToRgba(COLORS.foodGlow, 0.95));
    g.addColorStop(0.2, hexToRgba(COLORS.food, 0.9));
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r * 2.6, 0, Math.PI * 2); ctx.fill();

    ctx.translate(cx, cy); ctx.rotate(tt * 0.9);
    ctx.beginPath();
    const spikes = 6;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2;
      const rx = Math.cos(a) * r * (i % 2 ? 0.48 : 0.94);
      const ry = Math.sin(a) * r * (i % 2 ? 0.48 : 0.94);
      if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fillStyle = COLORS.food; ctx.fill();
    ctx.restore();
  }

  function drawSnake(t) {
    if (!snake.length) return;
    // compute centers by interpolating prevPositions->current
    const centers = [];
    for (let i = 0; i < snake.length; i++) {
      const prev = prevPositions[i] || snake[i];
      const cur = snake[i];
      const ix = lerp(prev.x + 0.5, cur.x + 0.5, t);
      const iy = lerp(prev.y + 0.5, cur.y + 0.5, t);
      centers.push({ x: offsetX + ix * cellSize, y: offsetY + iy * cellSize });
    }

    // layered strokes for rich neon
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    // outer glow stroke
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowBlur = 28; ctx.shadowColor = COLORS.snake2;
    ctx.lineWidth = Math.max(8, cellSize * 0.74);
    const g1 = ctx.createLinearGradient(offsetX, 0, offsetX + gridW * cellSize, 0);
    g1.addColorStop(0, COLORS.snake1);
    g1.addColorStop(1, COLORS.snake2);
    ctx.strokeStyle = g1;
    ctx.beginPath();
    for (let i = 0; i < centers.length; i++) {
      const p = centers[i];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else {
        const prev = centers[i - 1];
        const cx = (prev.x + p.x) / 2;
        const cy = (prev.y + p.y) / 2;
        ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
      }
    }
    ctx.stroke();

    // inner core
    ctx.shadowBlur = 10; ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = Math.max(4, cellSize * 0.36);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    for (let i = 0; i < centers.length; i++) {
      const p = centers[i];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else {
        const prev = centers[i - 1];
        const cx = (prev.x + p.x) / 2;
        const cy = (prev.y + p.y) / 2;
        ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
      }
    }
    ctx.stroke();

    // head glow & pupil
    const head = centers[centers.length - 1];
    ctx.beginPath();
    ctx.fillStyle = COLORS.snake2;
    ctx.shadowBlur = 24; ctx.shadowColor = COLORS.snake2;
    ctx.arc(head.x, head.y, Math.max(6, cellSize * 0.48), 0, Math.PI * 2); ctx.fill();

    ctx.beginPath();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.arc(head.x + Math.min(6, cellSize * 0.12), head.y - Math.min(4, cellSize * 0.08), Math.max(1, cellSize * 0.06), 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // trailing faint drops for motion (low-cost)
    ctx.save();
    ctx.globalAlpha = 0.12;
    for (let j = 0; j < centers.length; j += Math.ceil(Math.max(2, cellSize / 12))) {
      const p = centers[j];
      const s = (1 - j / centers.length) * (cellSize * 0.28);
      ctx.fillStyle = `rgba(161,75,255,${0.06 + j / centers.length * 0.06})`;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, s, s * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---- Particles ----
  function createEatParticles(cx, cy) {
    if (!particlesEnabled) return;
    const count = Math.min(38, Math.max(14, Math.floor(cellSize * 1.8)));
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const speed = 0.6 + Math.random() * 3.0;
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        life: 380 + Math.random() * 560, age: 0,
        size: 0.06 + Math.random() * 0.22,
        color: Math.random() > 0.5 ? COLORS.foodGlow : COLORS.particle
      });
    }
    // keep particles bounded
    if (particles.length > 500) particles.splice(0, particles.length - 500);
  }
  function updateParticles(dt) {
    for (let p of particles) {
      p.age += dt;
      p.vy += 0.002 * dt;
      p.x += p.vx * dt * 0.06;
      p.y += p.vy * dt * 0.06;
    }
    for (let i = particles.length - 1; i >= 0; i--) if (particles[i].age >= particles[i].life) particles.splice(i, 1);
  }
  function drawParticles() {
    if (!particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let p of particles) {
      const alpha = Math.max(0, 1 - p.age / p.life);
      const px = offsetX + p.x * cellSize;
      const py = offsetY + p.y * cellSize;
      const size = cellSize * p.size;
      ctx.beginPath();
      ctx.shadowBlur = 20; ctx.shadowColor = p.color;
      ctx.fillStyle = hexToRgba(p.color, alpha * 0.95);
      ctx.arc(px, py, size * 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.shadowBlur = 0; ctx.fillStyle = hexToRgba('#fff', Math.min(1, alpha * 0.9)); ctx.arc(px, py, size * 0.56, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---- Helpers ----
  function lerp(a, b, t) { return a + (b - a) * t; }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function hexToRgba(hex, alpha = 1) {
    const h = hex.replace('#', '');
    let r, g, b;
    if (h.length === 3) {
      r = parseInt(h[0] + h[0], 16);
      g = parseInt(h[1] + h[1], 16);
      b = parseInt(h[2] + h[2], 16);
    } else {
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
    }
    return `rgba(${r},${g},${b},${alpha})`;
  }

  // ---- Audio effects ----
  function playEatSound() {
    if (!audioCtx || !soundEnabled) return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    o.type = 'sine'; o.frequency.setValueAtTime(900 + Math.random() * 240, t);
    const g = audioCtx.createGain(); g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.22);

    const o2 = audioCtx.createOscillator();
    o2.type = 'triangle'; o2.frequency.setValueAtTime(260, t);
    const g2 = audioCtx.createGain(); g2.gain.setValueAtTime(0.001, t);
    g2.gain.linearRampToValueAtTime(0.06, t + 0.01); g2.gain.linearRampToValueAtTime(0.0001, t + 0.14);
    o2.connect(g2); g2.connect(audioCtx.destination); o2.start(t); o2.stop(t + 0.16);
  }
  function playGameOverSound() {
    if (!audioCtx || !soundEnabled) return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.9);
    const g = audioCtx.createGain(); g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 1.0);
  }

  // ---- Start the app ----
  init();

  // expose for debugging
  window.NeonSnake = {
    start: startGame,
    stop: stopLoop,
    setDifficulty: (d) => { if (DIFF[d]) { difficulty = d; applyDifficulty(); } },
    setSound: (v) => { soundEnabled = !!v; toggleSound.checked = !!v; saveSettings(); },
    setParticles: (v) => { particlesEnabled = !!v; toggleParticles.checked = !!v; saveSettings(); }
  };
})();