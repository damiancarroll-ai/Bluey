(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const startOverlay = document.getElementById('startOverlay');
  const startBtn = document.getElementById('startBtn');
  const countOverlay = document.getElementById('countOverlay');
  const countNum = document.getElementById('countNum');

  const overlay = document.getElementById('overlay');
  const restartBtn = document.getElementById('restartBtn');
  const scoreEl = document.getElementById('scoreEl');
  const speedEl = document.getElementById('speedEl');
  const finalScoreEl = document.getElementById('finalScore');

  const W = canvas.width;  // 900
  const H = canvas.height; // 600

  // Controls
  const keys = { left:false, right:false, jump:false };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      keys.jump = true;
      if (!state.started) { /* ignore until game starts */ }
      if (state.gameOver) restart(true);
    }
    if (e.code === 'KeyR') restart(true);
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') keys.jump = false;
  });

  startBtn.addEventListener('click', () => beginCountdown());
  restartBtn.addEventListener('click', () => restart(true));

  // Physics & controls
  const GRAVITY = 2000;
  const MOVE_ACCEL = 2200;
  const AIR_ACCEL = 1400;
  const MAX_RUN_SPEED = 350;
  const FRICTION = 0.86;
  const JUMP_VELOCITY = -720;
  const COYOTE_TIME = 90; // ms
  const JUMP_BUFFER = 120; // ms

  // Difficulty scaling
  const BASE_SCROLL = 80;  // pixels per second (downwards)
  const SCROLL_GROWTH = 0.015; // per second
  const MIN_PLATFORM_W = 160;   // widened
  const MAX_PLATFORM_W = 320;   // widened
  const PLATFORM_H = 12;
  const BASE_GAP = 110;         // lower base gap to be safer
  const GAP_GROWTH = 0.06;      // slower growth
  const MIN_GAP = 80;

  // Guaranteed reach: cap gap using jump physics
  const MAX_VERTICAL_REACH = (Math.abs(JUMP_VELOCITY) * Math.abs(JUMP_VELOCITY)) / (2 * GRAVITY); // ~129.6px
  const MAX_SAFE_GAP = Math.min(110, Math.max(90, MAX_VERTICAL_REACH * 0.9)); // ~116 -> cap at 110

  // Horizontal reach constraint to keep lateral jumps reasonable
  const MAX_DX_REACH = 220;

  // Player
  const player = {
    x: W/2, y: H*0.7, vx: 0, vy: 0, r: 14,
    onGround: false,
    coyoteMs: 0,
    lastJumpMs: -9999,
    color: '#65d6ff'
  };

  // Platforms
  let platforms = [];
  let nextPlatformId = 1;

  // State
  const state = {
    time: 0,
    dt: 0,
    last: performance.now(),
    score: 0,
    gameOver: false,
    started: false,
    inCountdown: false,
    scrollSpeed: BASE_SCROLL,
    gap: BASE_GAP,
  };

  function resetWorld() {
    platforms = [];
    nextPlatformId = 1;

    // Create a mid-screen starter platform
    const startW = 240;
    const startX = (W - startW) / 2;
    const startY = H / 2;
    const startP = { id: nextPlatformId++, x: startX, y: startY, w: startW, h: PLATFORM_H, scored: true };
    platforms.push(startP);

    // Place player resting on it
    player.x = startX + startW / 2;
    player.y = startY - player.r;
    player.vx = 0; player.vy = 0;
    player.onGround = true; player.coyoteMs = 0; player.lastJumpMs = 9999;

    // Seed below
    let y = startY + 100;
    let prev = startP;
    while (y < H + 200) {
      prev = spawnPlatformAt(y, prev);
      y += 100;
    }

    // Seed above
    y = startY - Math.min(state.gap, MAX_SAFE_GAP);
    prev = startP;
    while (y > -H) {
      prev = spawnPlatformAt(y, prev);
      y -= Math.min(state.gap, MAX_SAFE_GAP);
    }
  }

  function spawnPlatformAt(yPos, prev) {
    const diff = Math.min(1.0 + state.time * 0.0015, 2.2);
    const minW = Math.max(MIN_PLATFORM_W - (diff-1)*30, 100);
    const maxW = Math.max(MAX_PLATFORM_W - (diff-1)*40, minW+60);
    const w = rand(minW, maxW);

    let x;
    if (prev) {
      const minReachX = Math.max(24, prev.x - MAX_DX_REACH);
      const maxReachX = Math.min(W - w - 24, prev.x + prev.w + MAX_DX_REACH - w);
      if (minReachX > maxReachX) {
        x = clamp(prev.x + (prev.w - w)/2, 24, W - w - 24);
      } else {
        x = rand(minReachX, maxReachX);
      }
    } else {
      x = rand(24, W - w - 24);
    }

    const id = nextPlatformId++;
    const p = { id, x, y: yPos, w, h: PLATFORM_H, scored: false };
    platforms.push(p);
    return p;
  }

  function highestPlatform() {
    let top = Infinity, ref = null;
    for (const p of platforms) if (p.y < top) { top = p.y; ref = p; }
    return ref;
  }

  function spawnNextIfNeeded() {
    const highest = highestPlatform();
    if (!highest) return;
    // use a safe gap
    const g = Math.min(MAX_SAFE_GAP, state.gap);
    let y = highest.y;
    while (y > -g) {
      y -= g;
      spawnPlatformAt(y, highest);
    }
  }

  function updateDifficulty(dt) {
    // Increase scroll speed and proposed gap over time
    state.scrollSpeed += SCROLL_GROWTH * state.scrollSpeed * (dt/1000);
    const proposed = Math.max(MIN_GAP, BASE_GAP + (state.time/1000) * GAP_GROWTH * BASE_GAP);
    state.gap = Math.min(proposed, MAX_SAFE_GAP);
    speedEl.textContent = (state.scrollSpeed/BASE_SCROLL).toFixed(2) + "x";
  }

  function updatePlayer(dt) {
    if (!state.started || state.gameOver || state.inCountdown) return;

    const accel = player.onGround ? MOVE_ACCEL : AIR_ACCEL;
    if (keys.left) player.vx -= accel * (dt/1000);
    if (keys.right) player.vx += accel * (dt/1000);

    if (!keys.left && !keys.right) player.vx *= FRICTION;
    player.vx = clamp(player.vx, -MAX_RUN_SPEED, MAX_RUN_SPEED);

    player.vy += GRAVITY * (dt/1000);
    player.y += state.scrollSpeed * (dt/1000);

    player.x += player.vx * (dt/1000);
    player.y += player.vy * (dt/1000);

    if (player.x < player.r) { player.x = player.r; player.vx = 0; }
    if (player.x > W - player.r) { player.x = W - player.r; player.vx = 0; }

    if (player.onGround) player.coyoteMs = COYOTE_TIME; else player.coyoteMs -= dt;
    if (keys.jump) player.lastJumpMs = 0; else player.lastJumpMs += dt;

    if (player.lastJumpMs <= JUMP_BUFFER && (player.onGround || player.coyoteMs > 0)) {
      player.vy = JUMP_VELOCITY;
      player.onGround = false;
      player.coyoteMs = 0;
      player.lastJumpMs = 9999;
    }

    // Land on platforms (zero-tolerance clamp)
    if (player.vy >= 0) {
      let landed = false;
      const dtSec = dt/1000;
      for (const p of platforms) {
        const withinX = (player.x >= p.x - player.r) && (player.x <= p.x + p.w + player.r);
        if (!withinX) continue;

        const prevBottom = player.y - player.vy*dtSec + player.r; // bottom at previous frame (pre-integration)
        const currBottom = player.y + player.r;
        const top = p.y;

        // If we crossed the platform top this frame, clamp hard.
        if (prevBottom <= top && currBottom >= top) {
          player.y = top - player.r;
          player.vy = 0;
          player.onGround = true;
          landed = true;
          if (!p.scored) {
            p.scored = true;
            state.score += 1;
            scoreEl.textContent = state.score;
          }
          break;
        }
      }
      if (!landed) {
        // Safety snap: if slightly embedded due to numeric issues, hard-clamp up to surface.
        for (const p of platforms) {
          const withinX = (player.x >= p.x - player.r) && (player.x <= p.x + p.w + player.r);
          if (!withinX) continue;
          const top = p.y;
          const currBottom = player.y + player.r;
          // If inside the platform thickness tolerance, snap out
          if (currBottom > top && currBottom < top + 8) {
            player.y = top - player.r;
            player.vy = 0;
            player.onGround = true;
            break;
          }
        }
      }
    } else {
      player.onGround = false;
    }

    // Only failure: touching the bottom
    if (player.y - player.r > H) {
      gameOver();
    }
  }

  function updatePlatforms(dt) {
    if (!state.started || state.gameOver || state.inCountdown) return;
    const dy = state.scrollSpeed * (dt/1000);
    for (const p of platforms) p.y += dy;
    platforms = platforms.filter(p => p.y < H + 40);
    spawnNextIfNeeded();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    for (const p of platforms) drawPlatform(p);
    drawPlayer();
  }

  function drawBackground() {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0c0f18');
    grad.addColorStop(1, '#090b12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.globalAlpha = 0.08;
    ctx.strokeStyle = '#7bb1ff';
    for (let y = 0; y < H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, Math.floor(y)+0.5);
      ctx.lineTo(W, Math.floor(y)+0.5);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawPlatform(p) {
    ctx.fillStyle = '#2de39c';
    ctx.fillRect(Math.floor(p.x), Math.floor(p.y), Math.floor(p.w), Math.floor(p.h));
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.floor(p.x)+1, Math.floor(p.y)+1, Math.floor(p.w)-2, Math.floor(p.h)-2);
  }

  function drawPlayer() {
    ctx.beginPath();
    ctx.arc(Math.floor(player.x), Math.floor(player.y), player.r, 0, Math.PI*2);
    ctx.fillStyle = player.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.stroke();
  }

  function gameOver() {
    state.gameOver = true;
    finalScoreEl.textContent = 'Score: ' + state.score;
    overlay.classList.remove('hidden');
  }

  function hardResetValues() {
    state.time = 0;
    state.score = 0;
    state.gameOver = false;
    state.scrollSpeed = BASE_SCROLL;
    state.gap = Math.min(BASE_GAP, MAX_SAFE_GAP);
    scoreEl.textContent = '0';
    speedEl.textContent = '1.0x';
  }

  function restart(fromGameOver=false) {
    hardResetValues();
    overlay.classList.add('hidden');
    resetWorld();
    beginCountdown();
  }

  function beginCountdown() {
    if (state.inCountdown) return;
    startOverlay.classList.add('hidden');
    state.started = false;
    state.inCountdown = true;

    let seq = [3,2,1,'Go!'];
    let idx = 0;
    countNum.textContent = seq[idx];
    countOverlay.classList.remove('hidden');

    const step = () => {
      idx++;
      if (idx < seq.length) {
        countNum.textContent = seq[idx];
        setTimeout(step, 800);
      } else {
        state.started = true;
        state.inCountdown = false;
        countOverlay.classList.add('hidden');
        state.last = performance.now();
      }
    };
    setTimeout(step, 800);
  }

  function rand(min, max) { return Math.random()*(max-min)+min; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function tick(ts) {
    const now = ts || performance.now();
    state.dt = now - state.last;
    state.last = now;
    if (state.dt > 100) state.dt = 100;

    updateDifficulty(state.dt);
    updatePlayer(state.dt);
    updatePlatforms(state.dt);
    draw();
    requestAnimationFrame(tick);
  }

  // Initialize to show player resting mid-screen before start
  hardResetValues();
  resetWorld();
  requestAnimationFrame(tick);
})();