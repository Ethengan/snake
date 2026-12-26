/* ============================================================
   贪吃蛇 · Snake
   纯原生 JavaScript + Canvas，无任何外部依赖。
   ============================================================ */

(() => {
  'use strict';

  // ============================================================
  // 常量
  // ============================================================

  const COLS = 20;
  const ROWS = 20;
  const CELL = 24;
  const BOARD = COLS * CELL; // 480 逻辑像素，绘制时按实际尺寸缩放
  const TAU = Math.PI * 2;

  const POINTS_PER_APPLE = 10;
  const APPLES_PER_LEVEL = 3;
  // 每升一级的每步间隔（毫秒），越小越快
  const LEVEL_TICK_MS = [150, 138, 126, 114, 102, 92, 83, 75, 68];
  const MAX_LEVEL = LEVEL_TICK_MS.length;

  const STORAGE_BEST = 'snake.bestScore';
  const STORAGE_MUTED = 'snake.muted';
  const HIT_DELAY_MS = 420;
  const WIN_DELAY_MS = 480;

  const DIRS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  };

  // e.key（小写）或 e.code（小写）→ 动作
  const KEY_ACTIONS = {
    arrowup: 'up',
    arrowdown: 'down',
    arrowleft: 'left',
    arrowright: 'right',
    w: 'up',
    s: 'down',
    a: 'left',
    d: 'right',
    keyw: 'up',
    keys: 'down',
    keya: 'left',
    keyd: 'right',
    ' ': 'space',
    space: 'space',
    spacebar: 'space',
    enter: 'enter',
    p: 'toggle',
    keyp: 'toggle',
    escape: 'toggle',
  };

  const ARROW_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const PLAY_SVG =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z"/></svg>';

  // ============================================================
  // 工具
  // ============================================================

  const storage = {
    get(key, fallback) {
      try {
        const value = window.localStorage.getItem(key);
        return value === null ? fallback : value;
      } catch (err) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch (err) {
        /* 隐私模式或存储被禁用时静默忽略 */
      }
    },
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const lerp = (a, b, t) => a + (b - a) * t;

  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  // ============================================================
  // 音效（Web Audio，无外部音频文件）
  // ============================================================

  const Sound = (() => {
    let audio = null;

    function context() {
      if (muted) return null;
      try {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return null;
        if (!audio) audio = new AudioCtor();
        if (audio.state === 'suspended') {
          audio.resume().catch(() => {});
        }
        return audio;
      } catch (err) {
        return null;
      }
    }

    function tone(ctxAudio, freq, delay, duration, volume, type, endFreq) {
      if (!ctxAudio) return;
      try {
        const t0 = ctxAudio.currentTime + delay;
        const osc = ctxAudio.createOscillator();
        const gain = ctxAudio.createGain();

        osc.type = type || 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        if (endFreq) {
          osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
        }

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

        osc.connect(gain);
        gain.connect(ctxAudio.destination);
        osc.start(t0);
        osc.stop(t0 + duration + 0.03);
      } catch (err) {
        /* 忽略音频调度异常，不影响游戏 */
      }
    }

    return {
      unlock() {
        context();
      },
      start() {
        const c = context();
        if (!c) return;
        tone(c, 440, 0, 0.12, 0.07, 'triangle');
        tone(c, 554.37, 0.07, 0.12, 0.07, 'triangle');
        tone(c, 659.25, 0.14, 0.16, 0.08, 'triangle');
      },
      eat() {
        const c = context();
        if (!c) return;
        tone(c, 660, 0, 0.08, 0.085, 'triangle', 880);
        tone(c, 990, 0.055, 0.1, 0.06, 'sine', 1320);
      },
      pause() {
        const c = context();
        if (!c) return;
        tone(c, 420, 0, 0.12, 0.06, 'sine', 300);
      },
      resume() {
        const c = context();
        if (!c) return;
        tone(c, 330, 0, 0.12, 0.06, 'sine', 520);
      },
      over() {
        const c = context();
        if (!c) return;
        [
          [392, 0],
          [329.63, 0.11],
          [261.63, 0.22],
          [196, 0.35],
        ].forEach(([freq, delay]) => tone(c, freq, delay, 0.22, 0.075, 'triangle'));
      },
      win() {
        const c = context();
        if (!c) return;
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          tone(c, freq, i * 0.09, 0.22, 0.07, 'triangle');
        });
      },
      toggle() {
        const c = context();
        if (!c) return;
        tone(c, 620, 0, 0.07, 0.05, 'sine', 760);
      },
    };
  })();

  // ============================================================
  // DOM
  // ============================================================

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const boardWrap = document.getElementById('boardWrap');
  const overlay = document.getElementById('overlay');
  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const lengthEl = document.getElementById('length');
  const levelEl = document.getElementById('level');
  const scoreCard = document.getElementById('scoreCard');
  const bestCard = document.getElementById('bestCard');
  const lengthCard = document.getElementById('lengthCard');
  const levelCard = document.getElementById('levelCard');
  const pauseBtn = document.getElementById('pauseBtn');
  const pauseLabel = document.getElementById('pauseLabel');
  const restartBtn = document.getElementById('restartBtn');
  const soundBtn = document.getElementById('soundBtn');
  const dpadButtons = Array.from(document.querySelectorAll('[data-dir]'));

  // ============================================================
  // 状态
  // ============================================================

  let state = 'ready'; // ready | running | paused | over | won

  let snake = []; // 蛇身格子，[0] 为蛇头
  let dir = DIRS.right; // 当前前进方向（下一次 step 使用）
  let dirQueue = []; // 预输入的方向队列，最多 2 个
  let facing = DIRS.right; // 蛇头朝向（用于绘制眼睛 / 舌头）

  let food = null; // { x, y, spawnAt }

  // 平滑移动动画：从上一格的状态插值到当前 snake
  let prevTail = null; // 上一步的蛇尾位置
  let grewLast = false; // 上一步是否吃到苹果（蛇尾不收缩）
  let hasAnim = false; // 是否已经走过第一步

  let tickMs = LEVEL_TICK_MS[0];
  let tickAccum = 0;

  let score = 0;
  let apples = 0;
  let level = 1;
  let best = 0;
  let bestAtStart = 0;

  let particles = [];
  let popups = [];

  let overlayTimer = 0;
  let overlayReady = false;
  let hitTimer = 0;

  let lastFrame = performance.now();
  let swipeStart = null;
  let muted = false;

  let bodyGradient = null;

  // ============================================================
  // 界面辅助
  // ============================================================

  function bumpCard(card) {
    if (!card) return;
    card.classList.remove('is-bump');
    void card.offsetWidth; // 强制重排以重启动画
    card.classList.add('is-bump');
  }

  function updateHud() {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
    lengthEl.textContent = String(snake.length);
    levelEl.textContent = String(level);
  }

  function updateControls() {
    const canPause = state === 'running' || state === 'paused';
    pauseBtn.disabled = !canPause;
    pauseBtn.classList.toggle('is-paused', state === 'paused');
    pauseLabel.textContent = state === 'paused' ? '继续' : '暂停';
    pauseBtn.setAttribute('aria-label', state === 'paused' ? '继续游戏' : '暂停游戏');
  }

  function syncSoundButton() {
    soundBtn.classList.toggle('is-muted', muted);
    const label = muted ? '开启音效' : '关闭音效';
    soundBtn.setAttribute('aria-label', label);
    soundBtn.title = label;
  }

  function blurActive() {
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === 'function') {
      active.blur();
    }
  }

  // 触屏设备上隐藏键盘提示，换成触屏文案
  function isTouchUi() {
    return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function hintMarkup(desktopHtml, touchText) {
    return isTouchUi() ? touchText : desktopHtml;
  }

  function overlayMarkup(kind) {
    if (kind === 'start') {
      return `
        <div class="overlay-card">
          <span class="overlay-pill">准备好了吗</span>
          <h2 class="overlay-title">开始贪吃蛇</h2>
          <p class="overlay-text">吃掉苹果让身体变长，别撞墙，也别咬到自己。</p>
          <button class="btn btn-primary btn-lg" type="button" data-overlay-action="start">
            <span>开始游戏</span>${ARROW_SVG}
          </button>
          <p class="overlay-hint">${hintMarkup(
            '按 <kbd>空格</kbd> 或 <kbd>Enter</kbd> 开始',
            '点击按钮开始，或轻点方向键直接出发'
          )}</p>
        </div>`;
    }

    if (kind === 'paused') {
      return `
        <div class="overlay-card">
          <span class="overlay-pill">已暂停</span>
          <h2 class="overlay-title">休息一下</h2>
          <p class="overlay-text">蛇在原地等你回来。</p>
          <button class="btn btn-primary btn-lg" type="button" data-overlay-action="resume">
            <span>继续游戏</span>${PLAY_SVG}
          </button>
          <p class="overlay-hint">${hintMarkup(
            '按 <kbd>空格</kbd> 或 <kbd>Enter</kbd> 继续',
            '点击按钮继续，或按下方「继续」'
          )}</p>
        </div>`;
    }

    if (kind === 'over') {
      const record = score > 0 && score > bestAtStart;
      const text = record
        ? '太厉害了，你刷新了最高分纪录！'
        : score === 0
          ? '别灰心，先熟悉一下方向键，再试一次吧。'
          : '就差一点点，再来一局超越自己！';
      return `
        <div class="overlay-card">
          <span class="overlay-pill${record ? ' is-gold' : ''}">${
            record ? 'NEW RECORD · 新纪录' : 'GAME OVER'
          }</span>
          <h2 class="overlay-title">${record ? '新纪录！' : '游戏结束'}</h2>
          <div class="result-stats">
            <div><span>本局得分</span><strong>${score}</strong></div>
            <div><span>最高分</span><strong>${best}</strong></div>
          </div>
          <p class="overlay-text">${text}</p>
          <button class="btn btn-primary btn-lg" type="button" data-overlay-action="restart">
            <span>再来一局</span>${ARROW_SVG}
          </button>
          <p class="overlay-hint">${hintMarkup('按 <kbd>Enter</kbd> 再来一局', '点击按钮，重新出发')}</p>
        </div>`;
    }

    // won
    return `
      <div class="overlay-card">
        <span class="overlay-pill is-gold">PERFECT · 满屏通关</span>
        <h2 class="overlay-title">你赢了！</h2>
        <div class="result-stats">
          <div><span>本局得分</span><strong>${score}</strong></div>
          <div><span>最高分</span><strong>${best}</strong></div>
        </div>
        <p class="overlay-text">整个棋盘都被你占领了，真正的贪吃蛇大师！</p>
        <button class="btn btn-primary btn-lg" type="button" data-overlay-action="restart">
          <span>再玩一次</span>${ARROW_SVG}
        </button>
        <p class="overlay-hint">${hintMarkup('按 <kbd>Enter</kbd> 再玩一次', '点击按钮，重新出发')}</p>
      </div>`;
  }

  function showOverlay(kind) {
    window.clearTimeout(overlayTimer);
    overlayReady = true;
    overlay.innerHTML = overlayMarkup(kind);
    overlay.classList.remove('is-hidden');
    overlay.inert = false;
    overlay.setAttribute('aria-hidden', 'false');
  }

  function hideOverlay() {
    window.clearTimeout(overlayTimer);
    overlayReady = false;
    overlay.classList.add('is-hidden');
    overlay.inert = true;
    overlay.setAttribute('aria-hidden', 'true');
  }

  function triggerHitEffect() {
    window.clearTimeout(hitTimer);
    boardWrap.classList.remove('is-shaking', 'is-hit');
    void boardWrap.offsetWidth;
    boardWrap.classList.add('is-shaking', 'is-hit');
    hitTimer = window.setTimeout(() => {
      boardWrap.classList.remove('is-shaking', 'is-hit');
    }, 620);
  }

  // ============================================================
  // 游戏逻辑
  // ============================================================

  function spawnFood() {
    const occupied = new Set(snake.map((c) => c.y * COLS + c.x));
    const free = [];
    for (let i = 0; i < COLS * ROWS; i++) {
      if (!occupied.has(i)) free.push(i);
    }
    if (free.length === 0) {
      food = null;
      return false;
    }
    const index = free[Math.floor(Math.random() * free.length)];
    food = {
      x: index % COLS,
      y: Math.floor(index / COLS),
      spawnAt: performance.now(),
    };
    return true;
  }

  function resetRound() {
    snake = [
      { x: 9, y: 10 },
      { x: 8, y: 10 },
      { x: 7, y: 10 },
    ];
    dir = DIRS.right;
    dirQueue = [];
    facing = DIRS.right;
    prevTail = null;
    grewLast = false;
    hasAnim = false;

    score = 0;
    apples = 0;
    level = 1;
    tickMs = LEVEL_TICK_MS[0];
    tickAccum = 0;
    bestAtStart = best;

    particles = [];
    popups = [];
    swipeStart = null;

    boardWrap.classList.remove('is-shaking', 'is-hit');
    window.clearTimeout(hitTimer);

    spawnFood();
    updateHud();
  }

  function queueDirection(next) {
    if (state !== 'running' || !next) return;
    const ref = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
    if (next.x === ref.x && next.y === ref.y) return; // 同方向
    if (next.x === -ref.x && next.y === -ref.y) return; // 禁止 180° 掉头
    if (dirQueue.length >= 2) return;
    dirQueue.push(next);
  }

  function handleDirection(name) {
    const next = DIRS[name];
    if (!next) return;
    if (state === 'ready') {
      startGame();
      queueDirection(next);
      return;
    }
    if (state === 'running') queueDirection(next);
  }

  function spawnEatParticles(cx, cy) {
    const colors = ['#ff6b6b', '#ff8f6b', '#ffd166', '#a3e635', '#ffffff'];
    const count = 16;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const speed = 45 + Math.random() * 125;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        life: 0,
        max: 380 + Math.random() * 280,
        size: 1.6 + Math.random() * 2.4,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }

  function spawnConfetti() {
    const colors = ['#86efac', '#4ade80', '#a3e635', '#fde047', '#fb7185', '#38bdf8', '#ffffff'];
    for (let i = 0; i < 64; i++) {
      particles.push({
        x: Math.random() * BOARD,
        y: -12 - Math.random() * 70,
        vx: (Math.random() - 0.5) * 80,
        vy: 50 + Math.random() * 130,
        life: 0,
        max: 1300 + Math.random() * 900,
        size: 2 + Math.random() * 2.6,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }

  // 每步（tick）推进一次
  function step() {
    if (dirQueue.length) dir = dirQueue.shift();
    facing = dir;

    const head = snake[0];
    const nx = head.x + dir.x;
    const ny = head.y + dir.y;

    // 撞墙
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
      endGame();
      return;
    }

    const eating = food !== null && nx === food.x && ny === food.y;

    // 撞到自己（没吃到食物时，蛇尾会离开当前格子，因此可以安全进入）
    const tailIndex = snake.length - 1;
    for (let i = 0; i < snake.length; i++) {
      if (!eating && i === tailIndex) break;
      if (snake[i].x === nx && snake[i].y === ny) {
        endGame();
        return;
      }
    }

    // 记录动画起点并推进蛇身
    prevTail = { x: snake[tailIndex].x, y: snake[tailIndex].y };
    grewLast = eating;
    snake.unshift({ x: nx, y: ny });
    hasAnim = true;

    if (!eating) {
      snake.pop();
      return;
    }

    // ---- 吃到苹果 ----
    apples += 1;
    score += POINTS_PER_APPLE;
    if (score > best) {
      best = score;
      storage.set(STORAGE_BEST, String(best));
    }

    const foodCx = (food.x + 0.5) * CELL;
    const foodCy = (food.y + 0.5) * CELL;
    spawnEatParticles(foodCx, foodCy);
    popups.push({
      x: foodCx,
      y: foodCy,
      text: '+' + POINTS_PER_APPLE,
      life: 0,
      duration: 850,
    });
    Sound.eat();
    bumpCard(scoreCard);
    if (bestCard && score === best) bumpCard(bestCard);

    const nextLevel = Math.min(MAX_LEVEL, Math.floor(apples / APPLES_PER_LEVEL) + 1);
    if (nextLevel !== level) {
      level = nextLevel;
      tickMs = LEVEL_TICK_MS[level - 1];
      // 提速后避免因上一速率的余量而立刻连走两步
      tickAccum = Math.min(tickAccum, tickMs * 0.4);
      bumpCard(levelCard);
    }

    // 棋盘被填满 → 通关
    if (snake.length >= COLS * ROWS) {
      food = null;
      updateHud();
      winGame();
      return;
    }

    if (!spawnFood()) {
      updateHud();
      winGame();
      return;
    }

    updateHud();
  }

  function startGame() {
    resetRound();
    state = 'running';
    hasAnim = false;
    tickAccum = tickMs * 0.45; // 给玩家一点点起跑反应时间
    hideOverlay();
    updateControls();
    Sound.start();
    blurActive();
  }

  function pauseGame() {
    if (state !== 'running') return;
    state = 'paused';
    swipeStart = null;
    showOverlay('paused');
    updateControls();
    Sound.pause();
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'running';
    hideOverlay();
    updateControls();
    Sound.resume();
    blurActive();
  }

  function endGame() {
    state = 'over';
    dirQueue = [];
    swipeStart = null;
    updateControls();
    Sound.over();
    triggerHitEffect();
    overlayTimer = window.setTimeout(() => {
      if (state === 'over') showOverlay('over');
    }, HIT_DELAY_MS);
  }

  function winGame() {
    state = 'won';
    dirQueue = [];
    swipeStart = null;
    updateControls();
    Sound.win();
    spawnConfetti();
    overlayTimer = window.setTimeout(() => {
      if (state === 'won') showOverlay('won');
    }, WIN_DELAY_MS);
  }

  // ============================================================
  // 特效更新
  // ============================================================

  function updateEffects(dt) {
    if (particles.length) {
      const seconds = dt / 1000;
      const drag = Math.pow(0.985, dt / 16.6667);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.max) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * seconds;
        p.y += p.vy * seconds;
        p.vy += 300 * seconds;
        p.vx *= drag;
      }
    }
    if (popups.length) {
      for (let i = popups.length - 1; i >= 0; i--) {
        popups[i].life += dt;
        if (popups[i].life >= popups[i].duration) popups.splice(i, 1);
      }
    }
  }

  // ============================================================
  // 绘制
  // ============================================================

  const cellCenter = (c) => ({ x: (c.x + 0.5) * CELL, y: (c.y + 0.5) * CELL });

  function drawBoard() {
    ctx.fillStyle = '#0a1322';
    ctx.fillRect(0, 0, BOARD, BOARD);

    // 柔和的中心光
    const glow = ctx.createRadialGradient(
      BOARD * 0.5,
      BOARD * 0.42,
      30,
      BOARD * 0.5,
      BOARD * 0.5,
      BOARD * 0.75
    );
    glow.addColorStop(0, 'rgba(45, 212, 191, 0.075)');
    glow.addColorStop(0.55, 'rgba(45, 212, 191, 0.02)');
    glow.addColorStop(1, 'rgba(10, 19, 34, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, BOARD, BOARD);

    // 极淡的棋盘格
    ctx.fillStyle = 'rgba(255, 255, 255, 0.012)';
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if ((x + y) % 2 === 0) ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }

    // 网格线
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < COLS; i++) {
      ctx.moveTo(i * CELL + 0.5, 0);
      ctx.lineTo(i * CELL + 0.5, BOARD);
    }
    for (let j = 1; j < ROWS; j++) {
      ctx.moveTo(0, j * CELL + 0.5);
      ctx.lineTo(BOARD, j * CELL + 0.5);
    }
    ctx.stroke();
  }

  function drawFood(now) {
    if (!food) return;

    const pop = easeOutBack(clamp((now - food.spawnAt) / 240, 0, 1));
    const cx = (food.x + 0.5) * CELL;
    const cy = (food.y + 0.5) * CELL;
    const pulse = 1 + Math.sin(now / 260) * 0.045;
    const s = pop * pulse;
    if (s <= 0.01) return;

    // 光晕
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, CELL * 1.25);
    glow.addColorStop(0, 'rgba(255, 92, 92, 0.3)');
    glow.addColorStop(0.55, 'rgba(255, 92, 92, 0.1)');
    glow.addColorStop(1, 'rgba(255, 92, 92, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, CELL * 1.25, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy + 1.5);
    ctx.scale(s, s);

    const r = CELL * 0.34;

    // 投影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.98, r * 0.95, r * 0.28, 0, 0, TAU);
    ctx.fill();

    // 苹果主体
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.1, 0, 0, r * 1.3);
    body.addColorStop(0, '#ffa294');
    body.addColorStop(0.45, '#ff5d5d');
    body.addColorStop(1, '#d9263f');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(-r * 0.25, 0, r * 0.82, 0, TAU);
    ctx.arc(r * 0.25, 0, r * 0.82, 0, TAU);
    ctx.arc(0, r * 0.08, r * 0.95, 0, TAU);
    ctx.fill();

    // 高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.42, -r * 0.38, r * 0.22, r * 0.12, -0.6, 0, TAU);
    ctx.fill();

    // 果柄
    ctx.strokeStyle = '#9a5b2c';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.quadraticCurveTo(r * 0.05, -r * 1.12, r * 0.28, -r * 1.2);
    ctx.stroke();

    // 叶子（轻轻摇摆）
    const sway = Math.sin(now / 500) * 0.14;
    ctx.save();
    ctx.translate(r * 0.22, -r * 1.02);
    ctx.rotate(-0.45 + sway);
    const leaf = ctx.createLinearGradient(0, -r * 0.25, r * 0.7, r * 0.1);
    leaf.addColorStop(0, '#86efac');
    leaf.addColorStop(1, '#22c55e');
    ctx.fillStyle = leaf;
    ctx.beginPath();
    ctx.ellipse(r * 0.34, 0, r * 0.42, r * 0.19, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function getBodyGradient() {
    if (!bodyGradient) {
      bodyGradient = ctx.createLinearGradient(
        BOARD * 0.08,
        BOARD * 0.94,
        BOARD * 0.92,
        BOARD * 0.06
      );
      bodyGradient.addColorStop(0, '#1fb98a');
      bodyGradient.addColorStop(0.45, '#3fd97a');
      bodyGradient.addColorStop(1, '#b4ee3f');
    }
    return bodyGradient;
  }

  function tracePath(points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
  }

  function drawSnake(now) {
    const n = snake.length;
    if (n === 0) return;

    const progress =
      (state === 'running' || state === 'paused') && hasAnim
        ? clamp(tickAccum / tickMs, 0, 1)
        : 1;

    // 构造平滑的蛇身路径：
    // 蛇尾从 prevTail 收缩到当前尾格；蛇头从上一格（snake[1]）伸向当前头格（snake[0]）。
    const headTo = cellCenter(snake[0]);
    const headFrom = n > 1 ? cellCenter(snake[1]) : { x: headTo.x - facing.x * CELL * 0.4, y: headTo.y - facing.y * CELL * 0.4 };
    const tailCur = cellCenter(snake[n - 1]);

    let tailTip = tailCur;
    if (!grewLast && hasAnim && prevTail) {
      const tailPrev = cellCenter(prevTail);
      tailTip = {
        x: lerp(tailPrev.x, tailCur.x, progress),
        y: lerp(tailPrev.y, tailCur.y, progress),
      };
    }

    const pts = [tailTip];
    for (let i = n - 1; i >= 1; i--) {
      const pt = cellCenter(snake[i]);
      const last = pts[pts.length - 1];
      if (Math.abs(pt.x - last.x) > 0.01 || Math.abs(pt.y - last.y) > 0.01) pts.push(pt);
    }
    const headTip = {
      x: lerp(headFrom.x, headTo.x, progress),
      y: lerp(headFrom.y, headTo.y, progress),
    };
    const last = pts[pts.length - 1];
    if (Math.abs(headTip.x - last.x) > 0.01 || Math.abs(headTip.y - last.y) > 0.01) {
      pts.push(headTip);
    }

    const bodyWidth = CELL * 0.72;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 深色描边，让蛇身和棋盘区分开
    tracePath(pts);
    ctx.strokeStyle = 'rgba(4, 14, 24, 0.7)';
    ctx.lineWidth = bodyWidth + 5;
    ctx.stroke();

    // 彩色蛇身 + 外发光
    ctx.save();
    ctx.shadowColor = 'rgba(74, 222, 128, 0.38)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    tracePath(pts);
    ctx.strokeStyle = getBodyGradient();
    ctx.lineWidth = bodyWidth;
    ctx.stroke();
    ctx.restore();

    // 中央柔和高光
    tracePath(pts);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.17)';
    ctx.lineWidth = bodyWidth * 0.36;
    ctx.stroke();

    // 节段小圆点
    ctx.fillStyle = 'rgba(5, 46, 32, 0.22)';
    for (let i = 1; i < n - 1; i++) {
      const c = cellCenter(snake[i]);
      ctx.beginPath();
      ctx.arc(c.x, c.y, CELL * 0.075, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    // ---- 蛇头 ----
    const hx = headTip.x;
    const hy = headTip.y;
    const R = CELL * 0.43;

    // 深色外圈
    ctx.fillStyle = 'rgba(4, 14, 24, 0.7)';
    ctx.beginPath();
    ctx.arc(hx, hy, R + 2.4, 0, TAU);
    ctx.fill();

    // 头部主体
    ctx.save();
    ctx.shadowColor = 'rgba(163, 230, 53, 0.48)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    const headGradient = ctx.createRadialGradient(
      hx - R * 0.35,
      hy - R * 0.42,
      R * 0.1,
      hx,
      hy,
      R * 1.08
    );
    headGradient.addColorStop(0, '#ecffb0');
    headGradient.addColorStop(0.45, '#b8f24d');
    headGradient.addColorStop(1, '#5bd45e');
    ctx.fillStyle = headGradient;
    ctx.beginPath();
    ctx.arc(hx, hy, R, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 眼睛
    const fx = facing.x;
    const fy = facing.y;
    const rx = -fy;
    const ry = fx;
    const eyeForward = R * 0.42;
    const eyeSide = R * 0.52;
    const eyeR = R * 0.34;

    for (const side of [-1, 1]) {
      const ex = hx + fx * eyeForward + rx * eyeSide * side;
      const ey = hy + fy * eyeForward + ry * eyeSide * side;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, eyeR, 0, TAU);
      ctx.fill();

      if (state === 'over') {
        // 游戏结束时变成 ×_×
        ctx.strokeStyle = '#0a2418';
        ctx.lineWidth = 1.9;
        ctx.lineCap = 'round';
        const k = eyeR * 0.55;
        ctx.beginPath();
        ctx.moveTo(ex - k, ey - k);
        ctx.lineTo(ex + k, ey + k);
        ctx.moveTo(ex + k, ey - k);
        ctx.lineTo(ex - k, ey + k);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#082016';
        const px = ex + fx * eyeR * 0.34;
        const py = ey + fy * eyeR * 0.34;
        ctx.beginPath();
        ctx.arc(px, py, eyeR * 0.56, 0, TAU);
        ctx.fill();

        // 眼神光
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.beginPath();
        ctx.arc(px - eyeR * 0.18, py - eyeR * 0.2, eyeR * 0.2, 0, TAU);
        ctx.fill();
      }
    }

    // 吐信子（仅在游戏进行中偶尔出现）
    if (state === 'running') {
      const phase = (now % 1700) / 1700;
      if (phase > 0.82 && phase < 0.95) {
        const k = Math.sin(((phase - 0.82) / 0.13) * Math.PI);
        if (k > 0.08) {
          const baseX = hx + fx * (R + 1.4);
          const baseY = hy + fy * (R + 1.4);
          const len = CELL * 0.34 * k;
          const tipX = baseX + fx * len;
          const tipY = baseY + fy * len;
          const fork = len * 0.38;

          ctx.strokeStyle = '#ff5d73';
          ctx.lineWidth = 2.1;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(baseX, baseY);
          ctx.lineTo(tipX, tipY);
          ctx.lineTo(tipX + rx * fork, tipY + ry * fork);
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(tipX - rx * fork, tipY - ry * fork);
          ctx.stroke();
        }
      }
    }
  }

  function drawParticles() {
    if (!particles.length) return;
    for (const p of particles) {
      const t = p.life / p.max;
      const alpha = Math.max(0, 1 - t * t);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - t * 0.45), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPopups() {
    if (!popups.length) return;
    ctx.save();
    ctx.font = '800 17px "Avenir Next", "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const pop of popups) {
      const t = clamp(pop.life / pop.duration, 0, 1);
      const ease = 1 - Math.pow(1 - t, 2.2);
      const x = clamp(pop.x, 22, BOARD - 22);
      const y = Math.max(14, pop.y - 10 - ease * 28);
      ctx.globalAlpha = 1 - Math.pow(t, 2.2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(6, 14, 26, 0.75)';
      ctx.strokeText(pop.text, x, y);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(pop.text, x, y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function draw(now) {
    if (!ctx || !canvas.width || !canvas.height) return;
    ctx.setTransform(canvas.width / BOARD, 0, 0, canvas.height / BOARD, 0, 0);
    drawBoard();
    if (food) drawFood(now);
    drawSnake(now);
    drawParticles();
    drawPopups();
  }

  // ============================================================
  // 尺寸自适应
  // ============================================================

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const cssW = rect.width || BOARD;
    const cssH = rect.height || cssW;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pxW = Math.max(1, Math.round(cssW * dpr));
    const pxH = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
  }

  // ============================================================
  // 主循环
  // ============================================================

  function frame(now) {
    const dt = clamp(now - lastFrame, 0, 100);
    lastFrame = now;

    if (state === 'running') {
      tickAccum += dt;
      while (state === 'running' && tickAccum >= tickMs) {
        tickAccum -= tickMs;
        step();
      }
    }

    if (state !== 'paused') updateEffects(dt);

    draw(now);
    window.requestAnimationFrame(frame);
  }

  // ============================================================
  // 输入：键盘
  // ============================================================

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;

    const key = (e.key || '').toLowerCase();
    const code = (e.code || '').toLowerCase();
    const action = KEY_ACTIONS[key] || KEY_ACTIONS[code] || null;
    if (!action) return;

    const isActivate = action === 'space' || action === 'enter';
    const target = e.target;
    const interactive =
      target && typeof target.closest === 'function'
        ? target.closest('button, a, input, textarea, select, [contenteditable="true"]')
        : null;

    // 焦点在按钮等控件上时，把空格 / 回车交给控件本身（无障碍）
    if (isActivate && interactive) return;

    e.preventDefault();
    if (e.repeat) return;
    Sound.unlock();

    if (DIRS[action]) {
      handleDirection(action);
      return;
    }

    if (action === 'space') {
      if (state === 'ready') startGame();
      else if (state === 'running') pauseGame();
      else if (state === 'paused') resumeGame();
      else if (overlayReady) startGame();
      return;
    }

    if (action === 'enter') {
      if (state === 'ready') startGame();
      else if (state === 'paused') resumeGame();
      else if (state === 'over' || state === 'won') {
        if (overlayReady) startGame();
      }
      return;
    }

    if (action === 'toggle') {
      if (state === 'running') pauseGame();
      else if (state === 'paused') resumeGame();
    }
  });

  // ============================================================
  // 输入：按钮
  // ============================================================

  overlay.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-overlay-action]');
    if (!btn) return;
    if (e.detail > 0) btn.blur();
    Sound.unlock();

    const action = btn.dataset.overlayAction;
    if (action === 'start' || action === 'restart') startGame();
    else if (action === 'resume') resumeGame();
  });

  pauseBtn.addEventListener('click', (e) => {
    Sound.unlock();
    if (e.detail > 0) pauseBtn.blur();
    if (state === 'running') pauseGame();
    else if (state === 'paused') resumeGame();
  });

  restartBtn.addEventListener('click', (e) => {
    Sound.unlock();
    if (e.detail > 0) restartBtn.blur();
    startGame();
  });

  soundBtn.addEventListener('click', (e) => {
    muted = !muted;
    storage.set(STORAGE_MUTED, muted ? '1' : '0');
    syncSoundButton();
    if (e.detail > 0) soundBtn.blur();
    if (!muted) Sound.toggle();
  });

  // HUD 卡片弹跳动画结束后移除 class
  [scoreCard, bestCard, lengthCard, levelCard].forEach((card) => {
    if (!card) return;
    card.addEventListener('animationend', () => card.classList.remove('is-bump'));
  });

  // ============================================================
  // 输入：触屏方向键 & 滑动
  // ============================================================

  function pressDpad(btn) {
    const name = btn.dataset.dir;
    if (!DIRS[name]) return;
    btn.classList.add('is-active');
    window.setTimeout(() => btn.classList.remove('is-active'), 110);
    Sound.unlock();
    handleDirection(name);
  }

  dpadButtons.forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pressDpad(btn);
    });
    btn.addEventListener('click', (e) => {
      // 键盘（detail === 0）触发的 click；指针操作已在 pointerdown 中处理
      if (e.detail === 0) pressDpad(btn);
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  boardWrap.addEventListener('pointerdown', (e) => {
    if (state !== 'running' || e.pointerType === 'mouse') return;
    if (e.target.closest && e.target.closest('button')) return;
    swipeStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try {
      boardWrap.setPointerCapture(e.pointerId);
    } catch (err) {
      /* 某些环境不支持指针捕获，忽略 */
    }
  });

  boardWrap.addEventListener('pointerup', (e) => {
    if (!swipeStart || e.pointerId !== swipeStart.id) return;
    const dx = e.clientX - swipeStart.x;
    const dy = e.clientY - swipeStart.y;
    swipeStart = null;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < 22) return;
    if (ax > ay) queueDirection(dx > 0 ? DIRS.right : DIRS.left);
    else queueDirection(dy > 0 ? DIRS.down : DIRS.up);
  });

  boardWrap.addEventListener('pointercancel', () => {
    swipeStart = null;
  });

  // ============================================================
  // 自动暂停 & 尺寸变化
  // ============================================================

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'running') pauseGame();
  });

  window.addEventListener('blur', () => {
    if (state === 'running') pauseGame();
  });

  window.addEventListener('resize', resizeCanvas);

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(boardWrap);
  }

  // ============================================================
  // 调试接口（仅在 URL 带 ?debug=1 时启用，方便自动化测试）
  // ============================================================

  function setupDebug() {
    window.__snakeDebug = {
      snapshot() {
        return {
          state,
          score,
          best,
          apples,
          level,
          tickMs,
          hasAnim,
          dir: { ...dir },
          facing: { ...facing },
          queue: dirQueue.map((d) => ({ ...d })),
          snake: snake.map((c) => ({ ...c })),
          food: food ? { x: food.x, y: food.y } : null,
          overlayReady,
          overlayAction: overlay.querySelector('[data-overlay-action]')
            ? overlay.querySelector('[data-overlay-action]').dataset.overlayAction
            : null,
        };
      },
      setSnake(cells) {
        if (!Array.isArray(cells) || !cells.length) return;
        snake = cells.map((c) => ({ x: c.x, y: c.y }));
        prevTail = null;
        grewLast = false;
        hasAnim = false;
        updateHud();
      },
      setFood(x, y) {
        if (!Number.isInteger(x) || !Number.isInteger(y)) return;
        food = { x, y, spawnAt: performance.now() - 1000 };
      },
    };
  }

  // ============================================================
  // 启动
  // ============================================================

  function init() {
    best = Math.max(0, parseInt(storage.get(STORAGE_BEST, '0'), 10) || 0);
    muted = storage.get(STORAGE_MUTED, '0') === '1';
    syncSoundButton();

    resizeCanvas();
    resetRound();
    state = 'ready';
    updateControls();
    showOverlay('start');

    if (new URLSearchParams(window.location.search).has('debug')) setupDebug();

    lastFrame = performance.now();
    window.requestAnimationFrame(frame);
  }

  init();
})();
