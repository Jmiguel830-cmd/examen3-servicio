(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const bestEl  = document.getElementById("best");
  const msgEl   = document.getElementById("msg");

  // --- Ajuste retina + responsive (usa tamaño CSS del canvas)
  function fitCanvas() {
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const rect = canvas.getBoundingClientRect();

    const w = Math.max(300, Math.floor(rect.width * dpr));
    const h = Math.max(240, Math.floor(rect.height * dpr));

    canvas.width = w;
    canvas.height = h;

    // Recolocar player en resize sin teletransportes raros
    player.y = canvas.height * 0.82;
    player.x = clamp(player.x, player.r, canvas.width - player.r);
  }
  window.addEventListener("resize", fitCanvas);

  // --- Utilidades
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

  // --- Estado del juego
  let running = true;
  let paused = false;
  let gameOver = false;
  let last = 0;

  // Score + best
  let score = 0;
  let best = Number(localStorage.getItem("bestScore") || "0");

  // Player (círculo con movimiento suave)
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

  // Partículas + screen shake
  let particles = [];
  let shake = 0;

  // Input teclado
  const keys = new Set();
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);

    if (k === "p") paused = !paused;
    if (k === "r") reset();
    if (k === " " && gameOver) reset();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  // Touch/drag (pointer)
  let touchActive = false;
  canvas.addEventListener("pointerdown", (e) => { touchActive = true; moveToPointer(e); });
  canvas.addEventListener("pointermove", (e) => { if (touchActive) moveToPointer(e); });
  window.addEventListener("pointerup", () => { touchActive = false; });

  function moveToPointer(e) {
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    player.x = clamp(px * canvas.width, player.r, canvas.width - player.r);
  }

  function drawHUD() {
    if (scoreEl) scoreEl.textContent = String(Math.floor(score));
    if (bestEl)  bestEl.textContent  = String(best);
  }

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

  function spawnObstacle() {
    const type = Math.random() < 0.25 ? "bar" : "block";
    const w = type === "bar"
      ? rand(canvas.width * 0.18, canvas.width * 0.28)
      : rand(28, 62);
    const h = type === "bar"
      ? rand(14, 22)
      : rand(18, 42);

    const x = rand(w * 0.5, canvas.width - w * 0.5);

    const base = rand(220, 320);
    const vy = base + score * 0.65;

    obstacles.push({
      x, y: -h,
      w, h,
      vy,
      hue: rand(330, 30)
    });
  }

  function kill() {
    running = false;
    gameOver = true;

    shake = 14;
    emitParticles(player.x, player.y, 95, 430);

    best = Math.max(best, Math.floor(score));
    localStorage.setItem("bestScore", String(best));
    drawHUD();

    setMsg(`💥 Game Over · Score: ${Math.floor(score)} · Best: ${best} · (R o SPACE para reiniciar)`);
  }

  function reset() {
    running = true;
    paused = false;
    gameOver = false;
    last = 0;

    score = 0;
    obstacles = [];
    particles = [];
    spawnT = 0;
    spawnEvery = 0.75;
    difficultyT = 0;
    shake = 0;

    player.vx = 0;
    player.ax = 0;
    player.x = canvas.width * 0.5;
    player.y = canvas.height * 0.82;

    drawHUD();
    setMsg("¡A jugar! ← → / A D · P pausa · R reinicia");
  }

  function update(dt) {
    // Dificultad progresiva
    difficultyT += dt;
    if (difficultyT >= 6.0) {
      difficultyT = 0;
      spawnEvery = Math.max(0.33, spawnEvery - 0.05);
      player.maxSpeed = Math.min(820, player.maxSpeed + 10);
    }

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

    // Spawn
    spawnT += dt;
    if (spawnT >= spawnEvery) {
      spawnT = 0;
      spawnObstacle();
      if (Math.random() < 0.18) spawnObstacle();
    }

    // Obstáculos
    for (const o of obstacles) o.y += o.vy * dt;
    obstacles = obstacles.filter(o => o.y < canvas.height + o.h + 40);

    // Colisiones
    for (const o of obstacles) {
      const rx = o.x - o.w * 0.5;
      const ry = o.y;
      if (rectCircleCollide(player.x, player.y, player.r, rx, ry, o.w, o.h)) {
        kill();
        break;
      }
    }

    // Partículas
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= (1 - 2.2 * dt);
      p.vy *= (1 - 2.2 * dt);
    }
    particles = particles.filter(p => p.life > 0);

    // Shake
    shake = Math.max(0, shake - 30 * dt);

    // Score por tiempo
    score += dt * 14;
    drawHUD();
  }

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

    ctx.restore();
  }

  function loop(ts) {
    if (!last) last = ts;
    const dt = Math.min(0.033, (ts - last) / 1000); // delta time cap
    last = ts;

    if (running && !paused && !gameOver) update(dt);
    draw();

    if (paused && !gameOver) setMsg("⏸ Pausa (P para continuar) · R reinicia");

    requestAnimationFrame(loop);
  }

  // Init
  fitCanvas();
  player.x = canvas.width * 0.5;
  player.y = canvas.height * 0.82;
  drawHUD();
  setMsg("¡A jugar! ← → / A D · P pausa · R reinicia");
  requestAnimationFrame(loop);
})();
