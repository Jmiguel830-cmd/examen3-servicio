(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const bestEl  = document.getElementById("best");
  const powerEl = document.getElementById("power");
  const msgEl   = document.getElementById("msg");
  const toastEl = document.getElementById("toast");

  // ============================================================
  //  Web Audio (beeps) — sin archivos externos (OscillatorNode)
  //  Nota: muchos navegadores exigen interacción del usuario.
  // ============================================================
  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function beep(freq = 440, dur = 0.08, type = "sine", vol = 0.10) {
    if (!audioCtx) return;

    const t0 = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // Activar audio con interacción
  window.addEventListener("keydown", ensureAudio, { once: true });
  window.addEventListener("pointerdown", ensureAudio, { once: true });

  // ============================================================
  //  Canvas responsive + retina
  // ============================================================
  function fitCanvas() {
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const rect = canvas.getBoundingClientRect();

    const w = Math.max(320, Math.floor(rect.width * dpr));
    const h = Math.max(260, Math.floor(rect.height * dpr));

    canvas.width = w;
    canvas.height = h;

    player.y = canvas.height * 0.82;
    player.x = clamp(player.x, player.r, canvas.width - player.r);
  }
  window.addEventListener("resize", fitCanvas);

  // ============================================================
  //  Utilidades
  // ============================================================
  const rand  = (a, b) => Math.random() * (b - a) + a;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function rectCircleCollide(cx, cy, cr, rx, ry, rw, rh) {
    const nx = clamp(cx, rx, rx + rw);
    const ny = clamp(cy, ry, ry + rh);
    const dx = cx - nx, dy = cy - ny;
    return dx * dx + dy * dy <= cr * cr;
  }

  function roundRectPath(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function setMsg(t) {
    if (msgEl) msgEl.textContent = t;
  }

  function toast(text) {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.classList.add("show");
    toastEl.setAttribute("aria-hidden", "false");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => {
      toastEl.classList.remove("show");
      toastEl.setAttribute("aria-hidden", "true");
    }, 650);
  }

  // ============================================================
  //  Estado del juego
  // ============================================================
  let running = true;
  let paused = false;
  let gameOver = false;
  let last = 0;

  // Score + best (localStorage)
  let score = 0;
  let best = Number(localStorage.getItem("bestScore") || "0");

  // Player
  const player = {
    x: 500,
    y: 400,
    r: 14,
    vx: 0,
    ax: 0,
    maxSpeed: 520,
    accel: 1800,
    friction: 1400
  };

  // Obstáculos
  let obstacles = [];
  let spawnT = 0;
  let spawnEvery = 0.75;
  let difficultyT = 0;

  // Near-miss tracking
  // (para no puntuar mil veces el mismo obstáculo)
  // scoredNearMiss: boolean

  // Partículas + shake
  let particles = [];
  let shake = 0;

  // Power-up SlowMo
  let powerups = [];
  let powerT = 0;
  let slowMoLeft = 0;     // segundos activos
  let slowFactor = 1.0;   // 1.0 normal, <1 lento

  // ============================================================
  //  Input teclado
  // ============================================================
  const keys = new Set();
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === "p") paused = !paused;
    if (k === "r") reset();
    if (k === " " && gameOver) reset();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  // Touch/drag
  let touchActive = false;
  canvas.addEventListener("pointerdown", (e) => { touchActive = true; moveToPointer(e); });
  canvas.addEventListener("pointermove", (e) => { if (touchActive) moveToPointer(e); });
  window.addEventListener("pointerup", () => { touchActive = false; });

  function moveToPointer(e) {
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    player.x = clamp(px * canvas.width, player.r, canvas.width - player.r);
  }

  // ============================================================
  //  HUD
  // ============================================================
  function drawHUD() {
    if (scoreEl) scoreEl.textContent = String(Math.floor(score));
    if (bestEl)  bestEl.textContent  = String(best);

    if (powerEl) {
      if (slowMoLeft > 0) powerEl.textContent = `SLOW (${slowMoLeft.toFixed(1)}s)`;
      else powerEl.textContent = "—";
    }
  }

  // ============================================================
  //  Spawns
  // ============================================================
  function spawnObstacle() {
    const type = Math.random() < 0.25 ? "bar" : "block";
    const w = type === "bar"
      ? rand(canvas.width * 0.18, canvas.width * 0.28)
      : rand(28, 62);
    const h = type === "bar"
      ? rand(14, 22)
      : rand(18, 42);

    const x = rand(w * 0.5, canvas.width - w * 0.5);

    // Velocidad escala con score
    const base = rand(220, 320);
    const vy = base + score * 0.65;

    obstacles.push({
      x, y: -h,
      w, h,
      vy,
      hue: rand(330, 30),
      scoredNearMiss: false
    });
  }

  function spawnPowerUp() {
    // Orbe que cae lento
    const r = 10;
    const x = rand(r + 8, canvas.width - r - 8);
    const vy = rand(140, 190);

    powerups.push({
      x, y: -r - 10,
      r,
      vy,
      kind: "slowmo"
    });
  }

  // ============================================================
  //  FX
  // ============================================================
  function emitParticles(x, y, n, power) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(power * 0.35, power);
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: rand(0.25, 0.65),
        r: rand(1.5, 3.2)
      });
    }
  }

  // ============================================================
  //  Game Over / Reset
  // ============================================================
  function kill() {
    running = false;
    gameOver = true;

    shake = 14;
    emitParticles(player.x, player.y, 95, 430);

    best = Math.max(best, Math.floor(score));
    localStorage.setItem("bestScore", String(best));

    drawHUD();
    setMsg(`💥 Game Over · Score: ${Math.floor(score)} · Best: ${best} · (R o SPACE para reiniciar)`);

    // Sonido muerte
    beep(110, 0.18, "sawtooth", 0.10);
    setTimeout(() => beep(80, 0.14, "square", 0.08), 60);
  }

  function reset() {
    running = true;
    paused = false;
    gameOver = false;
    last = 0;

    score = 0;
    obstacles = [];
    particles = [];
    powerups = [];

    spawnT = 0;
    spawnEvery = 0.75;
    difficultyT = 0;

    powerT = 0;
    slowMoLeft = 0;
    slowFactor = 1.0;

    shake = 0;

    player.vx = 0;
    player.ax = 0;
    player.x = canvas.width * 0.5;
    player.y = canvas.height * 0.82;

    drawHUD();
    setMsg("¡A jugar! ← → / A D · P pausa · R reinicia");

    // Sonido start
    beep(660, 0.07, "triangle", 0.08);
    setTimeout(() => beep(880, 0.07, "triangle", 0.08), 70);
  }

  // ============================================================
  //  Update
  // ============================================================
  function update(dt) {
    // SlowMo activo
    if (slowMoLeft > 0) {
      slowMoLeft = Math.max(0, slowMoLeft - dt);
      slowFactor = 0.45;
      if (slowMoLeft === 0) {
        slowFactor = 1.0;
        toast("Slow‑Mo OFF");
        beep(420, 0.06, "sine", 0.06);
      }
    } else {
      slowFactor = 1.0;
    }

    // Dificultad progresiva
    difficultyT += dt;
    if (difficultyT >= 6.0) {
      difficultyT = 0;
      spawnEvery = Math.max(0.33, spawnEvery - 0.05);
      player.maxSpeed = Math.min(820, player.maxSpeed + 10);
    }

    // Control player
    const left  = keys.has("arrowleft") || keys.has("a");
    const right = keys.has("arrowright") || keys.has("d");

    player.ax = 0;
    if (left)  player.ax = -player.accel;
    if (right) player.ax =  player.accel;

    player.vx += player.ax * dt;

    // Fricción
    if (!left && !right) {
      const fr = player.friction * dt;
      if (Math.abs(player.vx) <= fr) player.vx = 0;
      else player.vx += player.vx > 0 ? -fr : fr;
    }

    player.vx = clamp(player.vx, -player.maxSpeed, player.maxSpeed);
    player.x += player.vx * dt;
    player.x = clamp(player.x, player.r, canvas.width - player.r);

    // Spawn obstáculos
    spawnT += dt;
    if (spawnT >= spawnEvery) {
      spawnT = 0;
      spawnObstacle();
      if (Math.random() < 0.18) spawnObstacle();
    }

    // Spawn power-up cada cierto tiempo con probabilidad
    powerT += dt;
    if (powerT >= 4.5) {
      powerT = 0;
      if (Math.random() < 0.30 && slowMoLeft <= 0) spawnPowerUp();
    }

    // Actualiza obstáculos (afectados por slowFactor)
    for (const o of obstacles) o.y += o.vy * dt * slowFactor;
    obstacles = obstacles.filter(o => o.y < canvas.height + o.h + 60);

    // Actualiza power-ups
    for (const p of powerups) p.y += p.vy * dt * slowFactor;
    powerups = powerups.filter(p => p.y < canvas.height + p.r + 60);

    // Colisiones obstáculos + near-miss
    for (const o of obstacles) {
      const rx = o.x - o.w * 0.5;
      const ry = o.y;

      // Colisión
      if (rectCircleCollide(player.x, player.y, player.r, rx, ry, o.w, o.h)) {
        kill();
        break;
      }

      // Near miss: si pasa muy cerca por arriba del jugador sin tocar
      // condición: obstáculo ya pasó la altura del jugador y quedó cerca en X
      if (!o.scoredNearMiss) {
        const passed = (o.y + o.h) > (player.y - player.r) && (o.y + o.h) < (player.y + player.r + 10);
        const dx = Math.abs(o.x - player.x);
        if (passed && dx < (player.r + o.w * 0.5 + 8)) {
          o.scoredNearMiss = true;
          score += 8; // bonus
          toast("🔥 Near miss +8");
          beep(980, 0.04, "square", 0.06);
        }
      }
    }

    // Colisión power-up
    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      const hit = (() => {
        const dx = p.x - player.x;
        const dy = p.y - player.y;
        return (dx*dx + dy*dy) <= (p.r + player.r) * (p.r + player.r);
      })();

      if (hit) {
        if (p.kind === "slowmo") {
          slowMoLeft = 3.5;
          toast("🟦 Slow‑Mo ON");
          score += 25;
          beep(520, 0.07, "triangle", 0.08);
          setTimeout(() => beep(780, 0.07, "triangle", 0.08), 70);
        }
        powerups.splice(i, 1);
      }
    }

    // Partículas
    for (const prt of particles) {
      prt.life -= dt;
      prt.x += prt.vx * dt;
      prt.y += prt.vy * dt;
      prt.vx *= (1 - 2.2 * dt);
      prt.vy *= (1 - 2.2 * dt);
    }
    particles = particles.filter(p => p.life > 0);

    // Shake
    shake = Math.max(0, shake - 30 * dt);

    // Score base por tiempo (si slowmo activo, sigues puntuando normal)
    score += dt * 14;
    drawHUD();
  }

  // ============================================================
  //  Draw
  // ============================================================
  function draw() {
    // Fondo con trail suave
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    const sx = shake ? rand(-shake, shake) : 0;
    const sy = shake ? rand(-shake, shake) : 0;

    ctx.save();
    ctx.translate(sx, sy);

    // Grid sutil
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.strokeStyle = "rgba(120,90,255,0.45)";
    ctx.lineWidth = 1;
    for (let y = 0; y < canvas.height; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
    ctx.restore();

    // Power-ups
    for (const p of powerups) {
      ctx.save();
      ctx.shadowColor = "rgba(80,200,255,0.85)";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "rgba(80,200,255,0.95)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // anillo
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Obstáculos
    for (const o of obstacles) {
      const x = o.x - o.w * 0.5;
      const y = o.y;
      const hue = o.hue;

      ctx.save();
      ctx.shadowColor = `hsla(${hue}, 90%, 60%, 0.8)`;
      ctx.shadowBlur = 18;
      ctx.fillStyle = `hsla(${hue}, 90%, 60%, 0.9)`;
      roundRectPath(x, y, o.w, o.h, 10);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = "rgba(0,0,0,0.18)";
      roundRectPath(x + 3, y + 3, o.w - 6, o.h - 6, 9);
      ctx.fill();
    }

    // Player
    ctx.save();
    ctx.shadowColor = "rgba(34,197,94,0.8)";
    ctx.shadowBlur = 18;
    const grad = ctx.createRadialGradient(player.x - 5, player.y - 6, 3, player.x, player.y, player.r + 10);
    grad.addColorStop(0, "rgba(34,197,94,0.95)");
    grad.addColorStop(1, "rgba(124,92,255,0.75)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Partículas
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life * 1.6);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Overlay slowmo (tinte leve)
    if (slowMoLeft > 0) {
      ctx.save();
      ctx.globalAlpha = 0.06;
      ctx.fillStyle = "rgba(80,200,255,1)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    ctx.restore();
  }

  // ============================================================
  //  Loop (requestAnimationFrame con timestamp)
  // ============================================================
  function loop(ts) {
    if (!last) last = ts;
    const dt = Math.min(0.033, (ts - last) / 1000);
    last = ts;

    if (running && !paused && !gameOver) update(dt);
    draw();

    if (paused && !gameOver) setMsg("⏸ Pausa (P para continuar) · R reinicia");

    requestAnimationFrame(loop);
  }

  // ============================================================
  //  Init
  // ============================================================
  fitCanvas();
  player.x = canvas.width * 0.5;
  player.y = canvas.height * 0.82;

  drawHUD();
  setMsg("¡A jugar! ← → / A D · P pausa · R reinicia");

  requestAnimationFrame(loop);
})();

