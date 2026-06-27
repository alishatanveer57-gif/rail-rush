/* ============================================================
   RAIL RUSH — a pseudo-3D three-lane endless runner.
   Pure HTML5 Canvas + vanilla JS. No libraries, no assets,
   no network. Everything is drawn and synthesized at runtime.
   ============================================================ */
(() => {
  "use strict";

  // ---------- Canvas / sizing ----------
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, DPR = 1;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  // ---------- Perspective projection ----------
  // Objects live at depth z (ZNEAR = player plane .. ZFAR = spawn).
  // t = ZNEAR/z gives a 0..1 scale that drives x, y and size.
  const ZNEAR = 260;
  const ZFAR = 2600;
  const LANE_X = 150;     // near-plane lane offset (px)
  const ROAD_HALF = 360;  // near-plane road half-width (px)

  const horizonY = () => H * 0.34;
  const groundY = () => H * 0.88;
  const laneWorldX = (lane) => (lane - 1) * LANE_X; // lanes 0,1,2

  function project(z, worldX) {
    const t = ZNEAR / z;
    return {
      x: W / 2 + worldX * t,
      y: horizonY() + (groundY() - horizonY()) * t,
      t,
    };
  }

  // ---------- Game state ----------
  const STATE = { MENU: 0, PLAY: 1, OVER: 2, PAUSE: 3 };
  let state = STATE.MENU;

  const player = {
    lane: 1, x: 0, targetX: 0,
    y: 0,            // vertical offset above ground (jump), positive = up
    vy: 0,
    onGround: true,
    rolling: false,
    rollTime: 0,
    run: 0,          // run animation phase
    tilt: 0,         // lean while changing lanes
  };

  let obstacles = [];
  let coins = [];
  let particles = [];
  let ties = [];     // railroad sleepers for the scrolling track
  let sideProps = []; // lamp posts whizzing by

  let speed = 0;          // z-units per second
  let baseSpeed = 820;
  let distance = 0;
  let score = 0;
  let coinCount = 0;
  let best = loadBest();
  let spawnTimer = 0;
  let coinTimer = 0;
  let shake = 0;          // screen-shake magnitude
  let flash = 0;          // white flash on crash
  let elapsed = 0;
  let clouds = [];

  const GRAVITY = 2600;
  const JUMP_V = 980;
  const ROLL_DURATION = 0.55;
  const LANE_LERP = 14;

  // ---------- Persistence ----------
  function loadBest() {
    try { return parseInt(localStorage.getItem("railrush_best") || "0", 10) || 0; }
    catch (e) { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem("railrush_best", String(v)); } catch (e) {}
  }

  // ---------- Audio (synthesized, no files) ----------
  let actx = null, muted = false;
  function audio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    return actx;
  }
  function beep(freq, dur, type = "square", vol = 0.12, slideTo = null) {
    if (muted) return;
    const a = audio(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
    g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  }
  const sfx = {
    jump:  () => beep(420, 0.18, "square", 0.12, 760),
    roll:  () => beep(300, 0.16, "sawtooth", 0.10, 160),
    coin:  () => { beep(900, 0.08, "square", 0.10); setTimeout(() => beep(1250, 0.09, "square", 0.10), 60); },
    swap:  () => beep(520, 0.06, "triangle", 0.07),
    crash: () => { beep(200, 0.5, "sawtooth", 0.2, 60); },
  };

  // ---------- Obstacle catalogue ----------
  // type: train (switch lane), low (jump), high (roll under)
  const O_TYPES = ["train", "low", "high", "train"];

  function reset() {
    player.lane = 1; player.x = laneWorldX(1); player.targetX = player.x;
    player.y = 0; player.vy = 0; player.onGround = true;
    player.rolling = false; player.rollTime = 0; player.run = 0; player.tilt = 0;
    obstacles = []; coins = []; particles = []; sideProps = [];
    speed = baseSpeed; distance = 0; score = 0; coinCount = 0;
    spawnTimer = 0.6; coinTimer = 0; shake = 0; flash = 0; elapsed = 0;

    // Build scrolling railroad ties.
    ties = [];
    const seg = 130;
    for (let z = ZNEAR; z < ZFAR; z += seg) ties.push({ z });

    // Build drifting clouds once.
    if (!clouds.length) {
      for (let i = 0; i < 6; i++) {
        clouds.push({ x: Math.random(), y: 0.05 + Math.random() * 0.18, s: 0.6 + Math.random() * 0.8, sp: 0.004 + Math.random() * 0.006 });
      }
    }
    // Seed a few side lamp posts.
    sideProps = [];
    for (let z = ZNEAR + 200; z < ZFAR; z += 520) {
      sideProps.push({ z, side: -1 });
      sideProps.push({ z: z + 260, side: 1 });
    }
  }

  // ---------- Spawning ----------
  function spawnRow() {
    // Choose 1–2 occupied lanes, always leaving at least one open path.
    const lanes = [0, 1, 2];
    const occupied = Math.random() < 0.55 ? 1 : 2;
    shuffle(lanes);
    const chosen = lanes.slice(0, occupied);
    for (const lane of chosen) {
      const type = O_TYPES[(Math.random() * O_TYPES.length) | 0];
      obstacles.push({
        lane, type, z: ZFAR,
        passed: false,
      });
    }
    // Sometimes drop a coin arc in a free lane.
    const freeLanes = lanes.filter((l) => !chosen.includes(l));
    if (freeLanes.length && Math.random() < 0.8) {
      const lane = freeLanes[(Math.random() * freeLanes.length) | 0];
      const arc = Math.random() < 0.35; // coin arc that invites a jump
      for (let i = 0; i < 5; i++) {
        coins.push({
          lane, z: ZFAR + i * 90,
          y: arc ? Math.sin((i / 4) * Math.PI) * 120 : 22,
          got: false, spin: Math.random() * Math.PI,
        });
      }
    }
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
  }

  // ---------- Input ----------
  function moveLane(dir) {
    if (state !== STATE.PLAY) return;
    const nl = Math.max(0, Math.min(2, player.lane + dir));
    if (nl !== player.lane) {
      player.lane = nl;
      player.targetX = laneWorldX(nl);
      player.tilt = dir * 0.5;
      sfx.swap();
    }
  }
  function jump() {
    if (state !== STATE.PLAY) return;
    if (player.onGround && !player.rolling) {
      player.vy = JUMP_V; player.onGround = false;
      sfx.jump();
    }
  }
  function roll() {
    if (state !== STATE.PLAY) return;
    if (!player.rolling) {
      player.rolling = true; player.rollTime = ROLL_DURATION;
      if (!player.onGround) { player.vy = -JUMP_V * 0.9; } // fast-drop into a roll
      sfx.roll();
    }
  }

  window.addEventListener("keydown", (e) => {
    switch (e.key) {
      case "ArrowLeft": case "a": case "A": moveLane(-1); break;
      case "ArrowRight": case "d": case "D": moveLane(1); break;
      case "ArrowUp": case "w": case "W": case " ": jump(); e.preventDefault(); break;
      case "ArrowDown": case "s": case "S": roll(); break;
      case "p": case "P": togglePause(); break;
    }
  });

  // Touch / swipe
  let touchStart = null;
  canvas.addEventListener("touchstart", (e) => {
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() };
  }, { passive: true });
  canvas.addEventListener("touchend", (e) => {
    if (!touchStart) return;
    const tch = e.changedTouches[0];
    const dx = tch.clientX - touchStart.x, dy = tch.clientY - touchStart.y;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    if (Math.max(adx, ady) < 24) { jump(); } // tap = jump
    else if (adx > ady) { moveLane(dx > 0 ? 1 : -1); }
    else { dy > 0 ? roll() : jump(); }
    touchStart = null;
  }, { passive: true });

  // On-screen buttons — use pointerdown for instant, latency-free response.
  document.querySelectorAll("#touch-controls button").forEach((b) => {
    const act = () => {
      const a = b.dataset.act;
      if (a === "left") moveLane(-1);
      else if (a === "right") moveLane(1);
      else if (a === "jump") jump();
      else if (a === "roll") roll();
    };
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); act(); });
  });

  // ---------- UI wiring ----------
  const el = (id) => document.getElementById(id);
  const ui = {
    hud: el("hud"), menu: el("menu"), over: el("gameover"), pause: el("pause"),
    touch: el("touch-controls"),
    score: el("score"), coins: el("coins"), speed: el("speed"),
    finalScore: el("finalScore"), finalCoins: el("finalCoins"),
    bestScore: el("bestScore"), bestMenu: el("bestMenu"),
  };
  ui.bestMenu.textContent = best;

  const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;

  function startGame() {
    audio(); // unlock on user gesture
    reset();
    state = STATE.PLAY;
    ui.menu.classList.add("hidden");
    ui.over.classList.add("hidden");
    ui.pause.classList.add("hidden");
    ui.hud.classList.remove("hidden");
    if (isTouch) ui.touch.classList.remove("hidden");
  }
  function gameOver() {
    state = STATE.OVER;
    shake = 26; flash = 1; sfx.crash();
    if (score > best) { best = score; saveBest(best); }
    ui.finalScore.textContent = score;
    ui.finalCoins.textContent = coinCount;
    ui.bestScore.textContent = best;
    ui.bestMenu.textContent = best;
    setTimeout(() => {
      ui.hud.classList.add("hidden");
      ui.touch.classList.add("hidden");
      ui.over.classList.remove("hidden");
    }, 700);
  }
  function togglePause() {
    if (state === STATE.PLAY) {
      state = STATE.PAUSE; ui.pause.classList.remove("hidden");
    } else if (state === STATE.PAUSE) {
      state = STATE.PLAY; ui.pause.classList.add("hidden");
    }
  }
  function quitToMenu() {
    state = STATE.MENU;
    ui.pause.classList.add("hidden");
    ui.hud.classList.add("hidden");
    ui.touch.classList.add("hidden");
    ui.menu.classList.remove("hidden");
  }

  el("playBtn").addEventListener("click", startGame);
  el("retryBtn").addEventListener("click", startGame);
  el("resumeBtn").addEventListener("click", togglePause);
  el("quitBtn").addEventListener("click", quitToMenu);
  el("pauseBtn").addEventListener("click", togglePause);
  el("muteBtn").addEventListener("click", () => {
    muted = !muted;
    el("muteBtn").textContent = muted ? "🔇" : "🔊";
  });

  // ---------- Update ----------
  function update(dt) {
    elapsed += dt;
    // Difficulty ramp: speed climbs slowly, capped.
    speed = Math.min(baseSpeed + elapsed * 26, 2200);
    distance += speed * dt;
    score = Math.floor(distance / 18) + coinCount * 5;

    // Player horizontal lerp toward lane.
    player.x += (player.targetX - player.x) * Math.min(1, dt * LANE_LERP);
    player.tilt *= Math.max(0, 1 - dt * 8);

    // Vertical (jump/gravity).
    if (!player.onGround) {
      player.vy -= GRAVITY * dt;
      player.y += player.vy * dt;
      if (player.y <= 0) { player.y = 0; player.vy = 0; player.onGround = true; }
    }
    // Roll timer.
    if (player.rolling) {
      player.rollTime -= dt;
      if (player.rollTime <= 0) player.rolling = false;
    }
    // Run animation speed scales with game speed.
    player.run += dt * (speed / 90);

    // Scroll ties.
    const dz = speed * dt;
    for (const tie of ties) {
      tie.z -= dz;
      if (tie.z < ZNEAR) tie.z += (ZFAR - ZNEAR);
    }
    for (const p of sideProps) {
      p.z -= dz;
      if (p.z < ZNEAR - 40) p.z += (ZFAR - ZNEAR);
    }

    // Spawn obstacles on a distance-based cadence.
    spawnTimer -= dt;
    const cadence = Math.max(0.55, 1.5 - elapsed * 0.012);
    if (spawnTimer <= 0) { spawnRow(); spawnTimer = cadence; }

    // Move obstacles & coins toward camera.
    for (const o of obstacles) o.z -= dz;
    for (const c of coins) c.z -= dz;

    // Collisions with obstacles.
    for (const o of obstacles) {
      if (o.passed) continue;
      // Player occupies the band around ZNEAR.
      if (o.z < ZNEAR + 70 && o.z > ZNEAR - 70) {
        if (o.lane === player.lane) {
          let safe = false;
          if (o.type === "low" && !player.onGround && player.y > 60) safe = true;       // jumped over
          if (o.type === "high" && player.rolling) safe = true;                          // rolled under
          // trains are never safe in-lane.
          if (!safe) { o.hit = true; gameOver(); return; }
        }
        o.passed = true;
      }
    }

    // Coin pickups.
    for (const c of coins) {
      if (c.got) continue;
      if (c.z < ZNEAR + 60 && c.z > ZNEAR - 60 && c.lane === player.lane) {
        const dy = Math.abs((player.y + 40) - c.y);
        if (dy < 90) {
          c.got = true; coinCount++; sfx.coin();
          spawnCoinBurst(project(c.z, laneWorldX(c.lane)).x, groundY() - c.y);
        }
      }
      c.spin += dt * 8;
    }

    // Cull off-screen.
    obstacles = obstacles.filter((o) => o.z > ZNEAR - 120 && !o.hit);
    coins = coins.filter((c) => c.z > ZNEAR - 120 && !c.got);

    // Particles.
    for (const p of particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt;
    }
    particles = particles.filter((p) => p.life > 0);

    // Running dust.
    if (player.onGround && Math.random() < 0.4) spawnDust();

    // Clouds drift.
    for (const cl of clouds) { cl.x += cl.sp * dt * 10; if (cl.x > 1.2) cl.x = -0.2; }

    // Decay effects.
    shake *= Math.max(0, 1 - dt * 6);
    flash *= Math.max(0, 1 - dt * 4);

    // HUD.
    ui.score.textContent = score;
    ui.coins.textContent = coinCount;
    ui.speed.textContent = "x" + (speed / baseSpeed).toFixed(1);
  }

  function spawnCoinBurst(x, y) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 180;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: 0.5, color: "#ffd34d", r: 3 + Math.random() * 3 });
    }
  }
  function spawnDust() {
    const px = W / 2 + player.x;
    particles.push({ x: px + (Math.random() - 0.5) * 30, y: groundY() - 4, vx: (Math.random() - 0.5) * 60, vy: -Math.random() * 80, life: 0.4, color: "rgba(200,210,230,0.5)", r: 2 + Math.random() * 3 });
  }

  // ---------- Rendering ----------
  function draw() {
    ctx.save();
    if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    drawSky();
    drawTrack();
    drawSideProps();

    // Depth-sort obstacles & coins so far ones draw first.
    const drawables = [];
    for (const o of obstacles) drawables.push({ z: o.z, kind: "obs", ref: o });
    for (const c of coins) drawables.push({ z: c.z, kind: "coin", ref: c });
    drawables.sort((a, b) => b.z - a.z);
    for (const d of drawables) {
      if (d.kind === "obs") drawObstacle(d.ref);
      else drawCoin(d.ref);
    }

    drawPlayer();
    drawParticles();

    ctx.restore();

    if (flash > 0.01) {
      ctx.fillStyle = `rgba(255,255,255,${flash * 0.7})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, horizonY());
    g.addColorStop(0, "#1a2a55");
    g.addColorStop(0.6, "#3b5ca8");
    g.addColorStop(1, "#ff9e6d");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, horizonY());

    // Sun glow.
    const sx = W * 0.5, sy = horizonY() * 0.95;
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.4);
    sg.addColorStop(0, "rgba(255,225,160,0.85)");
    sg.addColorStop(1, "rgba(255,225,160,0)");
    ctx.fillStyle = sg; ctx.fillRect(0, 0, W, horizonY());

    // City skyline silhouette (parallax-ish, static depth).
    ctx.fillStyle = "rgba(20,28,60,0.85)";
    const baseY = horizonY();
    let bx = 0; let seed = 7;
    while (bx < W) {
      seed = (seed * 9301 + 49297) % 233280;
      const r = seed / 233280;
      const bw = 26 + r * 46;
      const bh = 30 + ((seed >> 3) % 90);
      ctx.fillRect(bx, baseY - bh, bw, bh);
      // windows
      ctx.fillStyle = "rgba(120,150,220,0.25)";
      for (let wy = baseY - bh + 6; wy < baseY - 6; wy += 12)
        for (let wx = bx + 5; wx < bx + bw - 5; wx += 10)
          if ((wx + wy) % 3 === 0) ctx.fillRect(wx, wy, 4, 5);
      ctx.fillStyle = "rgba(20,28,60,0.85)";
      bx += bw + 6;
    }

    // Clouds.
    for (const cl of clouds) {
      const cx = cl.x * W, cy = cl.y * H, s = cl.s * 22;
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 2, s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + s * 1.6, cy + 4, s * 1.4, s * 0.8, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - s * 1.6, cy + 4, s * 1.4, s * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTrack() {
    const nearL = project(ZNEAR, -ROAD_HALF), nearR = project(ZNEAR, ROAD_HALF);
    const farL = project(ZFAR, -ROAD_HALF), farR = project(ZFAR, ROAD_HALF);

    // Gravel bed.
    ctx.fillStyle = "#6a6256";
    ctx.beginPath();
    ctx.moveTo(nearL.x, nearL.y); ctx.lineTo(nearR.x, nearR.y);
    ctx.lineTo(farR.x, farR.y); ctx.lineTo(farL.x, farL.y);
    ctx.closePath(); ctx.fill();

    // Sleepers (ties) — strong sense of speed.
    for (const tie of ties) {
      const p = project(tie.z, 0);
      const half = ROAD_HALF * p.t;
      const h = Math.max(2, 26 * p.t);
      const shade = 70 + ((tie.z | 0) % 2) * 18;
      ctx.fillStyle = `rgb(${shade},${shade - 20},${shade - 40})`;
      ctx.fillRect(p.x - half, p.y - h / 2, half * 2, h);
    }

    // Three lanes → 2 rail pairs each (steel rails).
    ctx.lineWidth = 1;
    for (let lane = 0; lane < 3; lane++) {
      const wx = laneWorldX(lane);
      for (const off of [-34, 34]) {
        const a = project(ZNEAR, wx + off), b = project(ZFAR, wx + off);
        ctx.strokeStyle = "rgba(210,220,235,0.85)";
        ctx.lineWidth = 4 * a.t;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }

    // Lane divider hints.
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 2;
    for (const bx of [-LANE_X / 2, LANE_X / 2]) {
      const a = project(ZNEAR, bx), b = project(ZFAR, bx);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    // Speed streaks at the sides.
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    for (let i = 0; i < 6; i++) {
      const z = ZNEAR + ((elapsed * speed * 2 + i * 400) % (ZFAR - ZNEAR));
      const side = i % 2 === 0 ? -1 : 1;
      const a = project(z, side * (ROAD_HALF + 80));
      const b = project(z + 120, side * (ROAD_HALF + 80));
      ctx.lineWidth = 6 * a.t;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }

  function drawSideProps() {
    for (const p of sideProps) {
      const base = project(p.z, p.side * (ROAD_HALF + 60));
      const top = project(p.z, p.side * (ROAD_HALF + 60));
      const h = 150 * base.t;
      // pole
      ctx.strokeStyle = "rgba(40,46,66,0.9)";
      ctx.lineWidth = Math.max(1, 6 * base.t);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, base.y - h); ctx.stroke();
      // lamp head
      ctx.fillStyle = "rgba(255,225,150,0.9)";
      const r = Math.max(1, 7 * base.t);
      ctx.beginPath(); ctx.arc(base.x, base.y - h, r, 0, Math.PI * 2); ctx.fill();
      // glow
      const g = ctx.createRadialGradient(base.x, base.y - h, 0, base.x, base.y - h, r * 5);
      g.addColorStop(0, "rgba(255,225,150,0.35)"); g.addColorStop(1, "rgba(255,225,150,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(base.x, base.y - h, r * 5, 0, Math.PI * 2); ctx.fill();
    }
  }

  // --- Obstacles ---
  const TRAIN_COLORS = ["#e8534e", "#3da9fc", "#f4b740", "#5bd1a0", "#b57bff"];
  function drawObstacle(o) {
    const p = project(o.z, laneWorldX(o.lane));
    const t = p.t;
    const w = 120 * t;

    if (o.type === "train") {
      const h = 150 * t, d = 90 * t;
      const col = TRAIN_COLORS[(o.lane + (o.z | 0)) % TRAIN_COLORS.length];
      // body
      roundRect(p.x - w / 2, p.y - h, w, h, 8 * t, col);
      // top
      ctx.fillStyle = shade(col, -30);
      ctx.fillRect(p.x - w / 2, p.y - h, w, d * 0.25);
      // windows
      ctx.fillStyle = "rgba(220,240,255,0.85)";
      const ww = w * 0.5, wh = h * 0.22;
      ctx.fillRect(p.x - ww / 2, p.y - h + h * 0.18, ww, wh);
      // stripe
      ctx.fillStyle = shade(col, -50);
      ctx.fillRect(p.x - w / 2, p.y - h * 0.42, w, h * 0.10);
      // headlights
      ctx.fillStyle = "#fff6c8";
      ctx.fillRect(p.x - w / 2 + 6 * t, p.y - 18 * t, 12 * t, 8 * t);
      ctx.fillRect(p.x + w / 2 - 18 * t, p.y - 18 * t, 12 * t, 8 * t);
    } else if (o.type === "low") {
      // jump barrier (short red/white)
      const h = 48 * t;
      roundRect(p.x - w / 2, p.y - h, w, h, 5 * t, "#ef4444");
      ctx.fillStyle = "#fff";
      for (let i = 0; i < 4; i++) ctx.fillRect(p.x - w / 2 + i * (w / 4), p.y - h, w / 8, h);
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(p.x - w / 2, p.y - 8 * t, w, 8 * t);
      hint(p.x, p.y - h - 18 * t, "▲", t);
    } else { // high — roll under
      const h = 150 * t, gap = 70 * t;
      // overhead bar with legs
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(p.x - w / 2, p.y - h, w, 22 * t);            // top bar
      ctx.fillRect(p.x - w / 2, p.y - h, 14 * t, h - gap);       // left leg
      ctx.fillRect(p.x + w / 2 - 14 * t, p.y - h, 14 * t, h - gap); // right leg
      // hazard stripes
      ctx.fillStyle = "#1f2937";
      for (let i = 0; i < 5; i++) ctx.fillRect(p.x - w / 2 + i * (w / 5), p.y - h, w / 10, 22 * t);
      hint(p.x, p.y - gap + 6 * t, "▼", t);
    }
  }
  function hint(x, y, ch, t) {
    if (t < 0.55) return;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = `bold ${22 * t}px system-ui`;
    ctx.textAlign = "center";
    ctx.fillText(ch, x, y);
  }

  // --- Coin ---
  function drawCoin(c) {
    const p = project(c.z, laneWorldX(c.lane));
    const t = p.t;
    const cy = p.y - c.y * t - 30 * t;
    const r = 16 * t;
    const wob = Math.abs(Math.cos(c.spin)); // spin → width oscillation
    ctx.save();
    ctx.translate(p.x, cy);
    // glow
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.4);
    g.addColorStop(0, "rgba(255,210,80,0.45)"); g.addColorStop(1, "rgba(255,210,80,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2); ctx.fill();
    // coin face
    ctx.fillStyle = "#ffd34d";
    ctx.beginPath(); ctx.ellipse(0, 0, r * (0.25 + 0.75 * wob), r, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#c98a18"; ctx.lineWidth = 2 * t; ctx.stroke();
    if (wob > 0.4) { ctx.fillStyle = "#c98a18"; ctx.font = `bold ${r}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("¢", 0, 1); }
    ctx.restore();
  }

  // --- Player character (original runner) ---
  // Coordinate system: origin (0,0) is the FEET at ground contact.
  // Everything is built upward with negative y.
  function drawPlayer() {
    const px = W / 2 + player.x;
    const baseY = groundY();
    const py = baseY - player.y; // jump lifts the whole body up

    // Shadow shrinks and fades as you jump.
    const sh = Math.max(0.25, 1 - player.y / 320);
    ctx.fillStyle = `rgba(0,0,0,${0.35 * sh})`;
    ctx.beginPath();
    ctx.ellipse(px, baseY + 4, 42 * sh, 12 * sh, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(player.tilt * 0.25);

    const run = player.run;

    // ----- Rolling: a tucked, spinning ball near the ground -----
    if (player.rolling) {
      ctx.translate(0, -22);
      ctx.rotate(run * 1.4);
      roundRect(-22, -16, 16, 28, 7, "#2f9e6e");   // backpack
      roundRect(-20, -20, 40, 40, 18, "#2b6cff");  // tucked body
      circle(11, -3, 13, "#f2c79a");               // head
      cap(11, -10, 13, "#ffcf33");                 // cap
      ctx.fillStyle = "#1f2937"; circle(17, -5, 2.2, "#1f2937"); // eye
      ctx.restore();
      return;
    }

    // ----- Running / jumping proportions (feet-origin) -----
    const legLen = 28, bodyH = 46, bodyW = 36, headR = 15;
    const hipY = -legLen;                 // hips sit one leg above the feet
    const shoulderY = hipY - bodyH * 0.82;
    const headY = hipY - bodyH - headR + 3;
    const airborne = !player.onGround;
    const swing = Math.sin(run) * (airborne ? 0.35 : 1);
    const legSwing = swing * 22;          // degrees
    const armSwing = swing * 20;

    // Legs swing about the hip. When airborne, tuck them up a bit.
    const airTuck = airborne ? -14 : 0;
    leg(-5, legSwing + airTuck);          // back leg
    leg(5, -legSwing + airTuck * 0.4);    // front leg

    // Backpack behind the torso.
    roundRect(-bodyW / 2 - 7, hipY - bodyH + 6, 15, bodyH * 0.72, 7, "#2f9e6e");
    ctx.fillStyle = "#1f7d56";
    ctx.fillRect(-bodyW / 2 - 7, hipY - bodyH * 0.5, 15, 6);

    // Torso (hoodie).
    roundRect(-bodyW / 2, hipY - bodyH, bodyW, bodyH, 12, "#2b6cff");
    ctx.fillStyle = "#1f4fd6"; // pocket
    ctx.fillRect(-bodyW / 2 + 6, hipY - bodyH * 0.4, bodyW - 12, bodyH * 0.22);
    ctx.strokeStyle = "#1a3aa8"; ctx.lineWidth = 2; // zipper
    ctx.beginPath(); ctx.moveTo(0, hipY - bodyH + 5); ctx.lineTo(0, hipY - bodyH * 0.18); ctx.stroke();

    // Arms swing about the shoulder.
    arm(-bodyW / 2 + 2, shoulderY, armSwing + (airborne ? -40 : 0));
    arm(bodyW / 2 - 2, shoulderY, -armSwing + (airborne ? -40 : 0));

    // Head + cap.
    circle(2, headY, headR, "#f2c79a");                 // face
    circle(2 - headR + 2, headY + 2, 4, "#e0b184");     // ear
    circle(8, headY - 1, 2.4, "#1f2937");               // eye
    cap(2, headY - 3, headR, "#ffcf33");                // cap

    ctx.restore();

    // ----- local part helpers (closure over ctx) -----
    function leg(x, deg) {
      ctx.save();
      ctx.translate(x, hipY);
      ctx.rotate(deg * Math.PI / 180);
      roundRect(-6, 0, 12, legLen, 5, "#22324e"); // leg
      roundRect(-7, legLen - 4, 17, 9, 4, "#e8e8e8"); // shoe
      ctx.restore();
    }
    function arm(x, y, deg) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(deg * Math.PI / 180);
      roundRect(-5, 0, 10, 24, 5, "#2356d6"); // sleeve
      circle(0, 26, 5, "#f2c79a");            // hand
      ctx.restore();
    }
  }

  // --- Particles ---
  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Small draw helpers ----------
  function roundRect(x, y, w, h, r, fill) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function circle(x, y, r, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  function cap(x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.arc(x, y, r, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillRect(x, y - 2, r + 8, 5); // brim
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
    r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    return `rgb(${r},${g},${b})`;
  }

  // ---------- Main loop ----------
  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05; // clamp after tab switches

    if (state === STATE.PLAY) update(dt);
    draw();

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Draw an initial idle frame for the menu backdrop.
  reset();
})();
