// Entrada de la portada (solo la primera visita de la sesión; ?intro=on la repite, ?intro=off la salta).
// 1. Una red neuronal se dibuja capa a capa y una señal la recorre (en su propio lienzo; se detiene al terminar).
// 2. El nombre se traza con glifos de una sola línea, como un plóter, y una caja de detección lo encuadra
//    (en un lienzo pequeño del tamaño de su franja; se detiene al terminar).
// 3. La pantalla se deshace en píxeles desde el nombre hacia fuera (reutilizando el lienzo principal a dpr=1).

const root = document.documentElement;
const BG = "#0c0a09";
const ACCENT = "#ff7a2f";
const K = 0.3;
const HOLD = 480;

const T = {
  es: {
    skip: "Saltar intro",
    cmd: "~/gonzalo-colina $ ./presentacion --es",
    place: "VALLADOLID · PALENCIA — 2026",
    tag: "desarrollador_software 0.99",
    sub: "fullstack · inteligencia artificial",
    log: [
      ["cargando experiencia", "ok"],
      ["compilando 6 proyectos", "ok"],
      ["entrenando red neuronal", "ok"],
      ["ejecutando inferencia", "ok"],
      ["candidato detectado", "0.99"],
    ],
  },
  en: {
    skip: "Skip intro",
    cmd: "~/gonzalo-colina $ ./introduction --en",
    place: "VALLADOLID · PALENCIA — 2026",
    tag: "software_developer 0.99",
    sub: "full-stack · artificial intelligence",
    log: [
      ["loading experience", "ok"],
      ["compiling 6 projects", "ok"],
      ["training neural network", "ok"],
      ["running inference", "ok"],
      ["candidate detected", "0.99"],
    ],
  },
}[root.lang] || null;

// Glifos de trazo único en una rejilla de 60 de alto (línea base y=60, altura de x y=24): [avance, longitud, trazo].
const GLYPHS = {
  G: [40, 146, "M35 10.7A19 30 0 1 0 35 49.3V33H22"],
  C: [38, 116, "M35 10.7A19 30 0 1 0 35 49.3"],
  o: [30, 101, "M15 24A14 18 0 1 0 15 60A14 18 0 1 0 15 24"],
  n: [28, 101, "M1 24V60M1 38C3 28 9 24 15 24S27 28 27 38V60"],
  z: [27, 90, "M2 24H25L2 60H26"],
  a: [29, 135, "M27 42A13 18 0 0 0 1 42A13 18 0 0 0 27 42M27 24V60"],
  l: [6, 60, "M3 0V60"],
  i: [6, 37, "M3 24V60M3 8V9"],
  B: [38, 206, "M3 0V60H20C30 60 36 54 36 45C36 36 30 29 20 29H3M20 29C28 29 33 23 33 14.5C33 6 28 0 20 0H3"],
  c: [26, 69, "M22.4 28.2A13 18 0 1 0 22.4 55.8"],
  e: [29, 110, "M1 42H27A13 18 0 1 0 22.4 55.8"],
  s: [26, 85, "M23 28.5C20.5 25.5 17 24 13 24C7 24 3 27 3 32.5C3 38.5 10 40 14 42C19 44 24 46 24 52C24 57 20 60 13.5 60C8.5 60 4.5 58 2 55"],
  á: [29, 147, "M27 42A13 18 0 0 0 1 42A13 18 0 0 0 27 42M27 24V60M12 16L19 6"],
  " ": [22, 0, ""],
};
const NAME = "Gonzalo Colina Báscones";
const SPACING = 9;

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const easeInOut = (p) => (p < 0.5 ? 2 * p * p : 1 - ((-2 * p + 2) ** 2) / 2);
const easeOutBack = (p) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2;
};
const prog = (t, delay, dur) => clamp01((t - delay * K) / (dur * K));

if (T && root.classList.contains("intro-on")) {
  clearTimeout(window.__introFailsafe);
  run();
}

function run() {
  const W = innerWidth;
  const H = innerHeight;
  const small = W < 640;
  const netDpr = small ? 1 : Math.min(devicePixelRatio || 1, 2);
  const focusDpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 2);
  const timers = [];
  let started = false;
  const queue = [];
  const later = (fn, ms) => (started ? timers.push(setTimeout(fn, ms * K)) : queue.push([fn, ms]));
  const page = [...document.querySelectorAll("body > :not(script)")];
  page.forEach((n) => (n.inert = true));
  scrollTo(0, 0);

  // ------------------------------------------------------------ estructura
  const intro = document.createElement("div");
  intro.className = "intro";
  intro.setAttribute("aria-hidden", "true");
  intro.innerHTML = `
    <p class="intro__corner intro__corner--tl">${T.cmd}</p>
    <p class="intro__corner intro__corner--tr">${T.place}</p>
    <ol class="intro__log"></ol>
    <div class="intro__progress"><i></i><span>000</span></div>
    <p class="intro__sub"></p>`;

  // Lienzo 1: red neuronal (toda la pantalla, dpr=1 en móvil; deja de pintarse a los ~450 ms)
  const netC = document.createElement("canvas");
  netC.className = "intro__canvas";
  netC.width = Math.round(W * netDpr);
  netC.height = Math.round(H * netDpr);
  const netCtx = netC.getContext("2d");

  const skip = document.createElement("button");
  skip.type = "button";
  skip.className = "intro__skip";
  skip.innerHTML = `${T.skip} <span aria-hidden="true">↗</span>`;

  // ------------------------------------------------------------ geometría de la red neuronal
  const layersX = small ? [0.1, 0.5, 0.9] : [0.07, 0.27, 0.5, 0.73, 0.93];
  const counts = small ? [4, 6, 3] : [4, 6, 7, 6, 3];
  const layers = layersX.map((fx, li) => {
    const n = counts[li];
    const top = H * 0.16;
    const span = H * 0.68;
    return Array.from({ length: n }, (_, i) => ({ x: W * fx, y: top + (span * (i + 0.5)) / n, li }));
  });
  const edges = [];
  for (let li = 0; li < layers.length - 1; li++)
    for (const a of layers[li])
      for (const b of layers[li + 1])
        edges.push({ ax: a.x, ay: a.y, dx: b.x - a.x, dy: b.y - a.y, delay: 80 + li * 170 + Math.random() * 120 });
  const route = layers.map((layer, li) => layer[Math.min(layer.length - 1, Math.floor(layer.length / 2) - (li % 2))]);
  const sigEdges = [];
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i];
    const b = route[i + 1];
    sigEdges.push({ ax: a.x, ay: a.y, dx: b.x - a.x, dy: b.y - a.y, delay: 900 + i * 180 });
  }
  const nodes = [];
  layers.forEach((layer, li) =>
    layer.forEach((n) => nodes.push({ x: n.x, y: n.y, on: route[li] === n, li, r: route[li] === n ? 5 : 3.5 })),
  );

  // ------------------------------------------------------------ geometría del nombre y detección (franja pequeña)
  const units = [...NAME].reduce((s, ch) => s + GLYPHS[ch][0] + SPACING, -SPACING);
  const scale = Math.min((W * (small ? 0.86 : 0.7)) / units, (H * 0.22) / 60);
  const nameW = units * scale;
  const nameH = 60 * scale;
  const nx = (W - nameW) / 2;
  const ny = H * 0.47 - nameH / 2;
  const pad = 14 * Math.max(scale, 1);
  const bx = nx - pad;
  const by = ny - pad;
  const bw = nameW + pad * 2;
  const bh = nameH + pad * 2;
  const tagH = small ? 20 : 24;
  const bandTop = Math.floor(by - tagH - 16);
  const bandH = Math.ceil(bh + tagH + 32);
  const nameStroke = (small ? 2 : 2.6) / scale;
  const boxPerim = 2 * (bw + bh);
  const tick = 16;

  // Placa oscura en CSS (estática, 0 ms/fotograma)
  const plate = document.createElement("div");
  plate.className = "intro__plate";
  Object.assign(plate.style, {
    left: `${nx - 60 * scale}px`,
    top: `${ny - 44 * scale}px`,
    width: `${nameW + 120 * scale}px`,
    height: `${nameH + 88 * scale}px`,
  });

  // Lienzo 2: solo la franja del nombre y la caja de detección (~5× menos píxeles que la pantalla completa)
  const focusC = document.createElement("canvas");
  focusC.className = "intro__focus";
  focusC.width = Math.round(W * focusDpr);
  focusC.height = Math.round(bandH * focusDpr);
  focusC.style.top = `${bandTop}px`;
  focusC.style.height = `${bandH}px`;
  const focusCtx = focusC.getContext("2d");

  const glyphs = [];
  let gx = 0;
  const totalLetters = [...NAME].filter((c) => c !== " ").length;
  let k = 0;
  for (const ch of NAME) {
    const [adv, len, d] = GLYPHS[ch];
    if (d) {
      glyphs.push({ path: new Path2D(d), x: gx, len, delay: 950 + (k * 1500) / totalLetters });
      k++;
    }
    gx += adv + SPACING;
  }

  const monoFont = '"Plex Mono", ui-monospace, monospace';
  focusCtx.font = `500 13px ${monoFont}`;
  const tagW = Math.ceil(focusCtx.measureText(T.tag).width) + 16;

  // ------------------------------------------------------------ pintado de la red neuronal
  const NET_END = (900 + (layers.length - 1) * 180 + 240) * K;
  const paintNet = (t) => {
    netCtx.setTransform(netDpr, 0, 0, netDpr, 0, 0);
    netCtx.clearRect(0, 0, W, H);

    // Aristas agrupadas en un solo stroke()
    netCtx.beginPath();
    netCtx.strokeStyle = "#3a332d";
    netCtx.lineWidth = 1;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const p = prog(t, e.delay, 520);
      if (p <= 0) continue;
      const f = p >= 1 ? 1 : easeInOut(p);
      netCtx.moveTo(e.ax, e.ay);
      netCtx.lineTo(e.ax + e.dx * f, e.ay + e.dy * f);
    }
    netCtx.stroke();

    // Señal naranja en 2 pasadas (brillo sin filter: drop-shadow)
    let hasSig = false;
    netCtx.beginPath();
    for (let i = 0; i < sigEdges.length; i++) {
      const s = sigEdges[i];
      const p = prog(t, s.delay, 220);
      if (p <= 0) continue;
      hasSig = true;
      netCtx.moveTo(s.ax, s.ay);
      netCtx.lineTo(s.ax + s.dx * p, s.ay + s.dy * p);
    }
    if (hasSig) {
      netCtx.strokeStyle = "rgba(255,122,47,0.32)";
      netCtx.lineWidth = 5;
      netCtx.stroke();
      netCtx.strokeStyle = ACCENT;
      netCtx.lineWidth = 1.6;
      netCtx.stroke();
    }

    // Nodos
    netCtx.lineWidth = 1.2;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const p = prog(t, 60 + n.li * 170, 420);
      if (p <= 0) continue;
      const sc = p >= 1 ? 1 : Math.max(0, easeOutBack(p));
      const r = n.r * sc;
      if (r <= 0.1) continue;
      const lit = n.on ? prog(t, 900 + n.li * 180, 160) : 0;
      netCtx.globalAlpha = Math.min(1, p * 2.5);
      netCtx.beginPath();
      netCtx.arc(n.x, n.y, r, 0, Math.PI * 2);
      netCtx.fillStyle = lit > 0.5 ? ACCENT : "#1d1a17";
      netCtx.fill();
      netCtx.strokeStyle = n.on ? ACCENT : "#6b5a4c";
      netCtx.stroke();
    }
    netCtx.globalAlpha = 1;
  };

  // ------------------------------------------------------------ pintado de la franja del nombre y detección
  const FOCUS_START = 950 * K;
  const FOCUS_END = 3850 * K;
  const lny = ny - bandTop;
  const lby = by - bandTop;
  const paintFocus = (t) => {
    focusCtx.setTransform(focusDpr, 0, 0, focusDpr, 0, 0);
    focusCtx.clearRect(0, 0, W, bandH);

    // Nombre trazado como plóter
    focusCtx.save();
    focusCtx.translate(nx, lny);
    focusCtx.scale(scale, scale);
    focusCtx.strokeStyle = "#f5f2ec";
    focusCtx.lineWidth = nameStroke;
    focusCtx.lineCap = "round";
    focusCtx.lineJoin = "round";
    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i];
      const p = prog(t, g.delay, 520);
      if (p <= 0) continue;
      focusCtx.save();
      focusCtx.translate(g.x, 0);
      if (p < 1) {
        const drawn = g.len * easeInOut(p);
        focusCtx.setLineDash([drawn, g.len + 4]);
      } else {
        focusCtx.setLineDash([]);
      }
      focusCtx.stroke(g.path);
      focusCtx.restore();
    }
    focusCtx.setLineDash([]);
    focusCtx.restore();

    // Línea de escaneo (2 pasadas)
    const sp = prog(t, 2350, 650);
    if (sp > 0 && sp < 1) {
      const sx = bx + bw * easeInOut(sp);
      const a = sp < 0.1 ? sp / 0.1 : sp > 0.9 ? (1 - sp) / 0.1 : 1;
      focusCtx.globalAlpha = a * 0.35;
      focusCtx.strokeStyle = "#ffc24b";
      focusCtx.lineWidth = 8;
      focusCtx.beginPath();
      focusCtx.moveTo(sx, lby - 10);
      focusCtx.lineTo(sx, lby + bh + 10);
      focusCtx.stroke();
      focusCtx.globalAlpha = a;
      focusCtx.lineWidth = 2;
      focusCtx.stroke();
      focusCtx.globalAlpha = 1;
    }

    // Caja de detección
    const bp = prog(t, 2900, 420);
    if (bp > 0) {
      focusCtx.strokeStyle = ACCENT;
      focusCtx.lineWidth = 1.5;
      if (bp < 1) focusCtx.setLineDash([boxPerim * easeInOut(bp), boxPerim + 4]);
      focusCtx.strokeRect(bx, lby, bw, bh);
      focusCtx.setLineDash([]);
    }

    // Esquinas
    const cp = prog(t, 3150, 260);
    if (cp > 0) {
      const s = 1.06 - 0.06 * easeInOut(cp);
      focusCtx.save();
      focusCtx.globalAlpha = cp;
      focusCtx.translate(bx + bw / 2, lby + bh / 2);
      focusCtx.scale(s, s);
      focusCtx.translate(-(bx + bw / 2), -(lby + bh / 2));
      focusCtx.strokeStyle = ACCENT;
      focusCtx.lineWidth = 3;
      focusCtx.beginPath();
      focusCtx.moveTo(bx, lby + tick);
      focusCtx.lineTo(bx, lby);
      focusCtx.lineTo(bx + tick, lby);
      focusCtx.moveTo(bx + bw, lby + tick);
      focusCtx.lineTo(bx + bw, lby);
      focusCtx.lineTo(bx + bw - tick, lby);
      focusCtx.moveTo(bx, lby + bh - tick);
      focusCtx.lineTo(bx, lby + bh);
      focusCtx.lineTo(bx + tick, lby + bh);
      focusCtx.moveTo(bx + bw, lby + bh - tick);
      focusCtx.lineTo(bx + bw, lby + bh);
      focusCtx.lineTo(bx + bw - tick, lby + bh);
      focusCtx.stroke();
      focusCtx.restore();
    }

    // Etiqueta de confianza
    const tp = prog(t, 3250, 360);
    if (tp > 0) {
      const w = tagW * easeInOut(tp);
      focusCtx.fillStyle = ACCENT;
      focusCtx.fillRect(bx - 1, lby - tagH, w, tagH);
      const txp = prog(t, 3500, 200);
      if (txp > 0) {
        focusCtx.globalAlpha = txp;
        focusCtx.fillStyle = "#1a0c04";
        focusCtx.font = `500 13px ${monoFont}`;
        focusCtx.textBaseline = "middle";
        focusCtx.fillText(T.tag, bx + 8, lby - tagH / 2 + 1);
        focusCtx.globalAlpha = 1;
      }
    }
  };

  intro.prepend(netC, plate, focusC);
  document.body.append(intro, skip);
  root.classList.add("intro-built");

  const sub = intro.querySelector(".intro__sub");
  sub.style.top = `${by + bh + 22}px`;
  later(() => type(sub, T.sub, 14 * K), 3450);

  // ------------------------------------------------------------ registro y progreso
  const log = intro.querySelector(".intro__log");
  T.log.forEach(([label, res], i) =>
    later(() => {
      const li = document.createElement("li");
      li.innerHTML = `<span>›</span> ${label} <b></b>`;
      log.append(li);
      later(() => (li.querySelector("b").textContent = res), 260);
    }, 250 + i * 720),
  );
  later(() => {
    intro.classList.add("is-idle");
    document.dispatchEvent(new Event("intro:idle"));
  }, 3900);

  const DUR = 4300;
  const TOTAL = DUR * K + HOLD;
  const bar = intro.querySelector(".intro__progress i");
  const pct = intro.querySelector(".intro__progress span");
  const barAnim = bar.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
    duration: TOTAL,
    easing: "cubic-bezier(.3333,.6667,.6667,1)",
    fill: "forwards",
  });
  barAnim.pause();
  let shown = "000";
  let counter = 0;
  const count = () => {
    const p = Math.min((barAnim.currentTime || 0) / TOTAL, 1);
    const n = String(Math.round((1 - (1 - p) * (1 - p)) * 100)).padStart(3, "0");
    if (n !== shown) pct.textContent = shown = n;
    if (p >= 1) clearInterval(counter);
  };

  // ------------------------------------------------------------ arranque en el segundo fotograma
  let netDone = false;
  let raf = requestAnimationFrame(() => {
    raf = requestAnimationFrame((t0) => {
      started = true;
      barAnim.play();
      queue.forEach(([fn, ms]) => later(fn, ms));
      counter = setInterval(count, 60);
      // quitar inert recalcula el estilo de toda la página (~570 elementos, 30-50 ms en un móvil de gama media):
      // se hace al final de la pausa, con la pantalla quieta, y no durante la disolución ni la entrada de la portada
      timers.push(setTimeout(release, TOTAL - 120));
      timers.push(setTimeout(() => finish(false), TOTAL));
      const loop = (now) => {
        const dt = now - t0;
        if (!netDone) {
          paintNet(dt);
          if (dt >= NET_END) {
            paintNet(NET_END + 100);
            netDone = true;
          }
        }
        if (dt >= FOCUS_START) paintFocus(dt);
        if (dt < FOCUS_END) raf = requestAnimationFrame(loop);
        else paintFocus(FOCUS_END + 100);
      };
      loop(t0);
    });
  });

  // ------------------------------------------------------------ salida
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    page.forEach((n) => (n.inert = false));
  };
  let leaving = false;
  const finish = (instant = false) => {
    if (leaving) return;
    leaving = true;
    timers.forEach(clearTimeout);
    clearInterval(counter);
    cancelAnimationFrame(raf);
    barAnim.cancel();
    removeEventListener("keydown", onKey);
    skip.remove();
    release();
    if (instant) {
      intro.remove();
      root.classList.add("intro-skipped");
      root.classList.remove("intro-on", "intro-built");
      document.dispatchEvent(new Event("intro:done"));
      return;
    }
    // el primer fotograma de la salida (casillas enteras, piezas ocultas y la portada en marcha) se queda quieto:
    // su recálculo de estilo (~190 elementos) ya no congela casillas que se están encogiendo
    dissolve(intro, netC, netCtx, { x: bx + bw / 2, y: by + bh / 2 }, () => root.classList.remove("intro-on"), () => {
      intro.remove();
      root.classList.remove("intro-built");
      document.dispatchEvent(new Event("intro:done"));
    });
  };
  const onKey = (e) => {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
      if (e.key === " ") e.preventDefault();
      finish(true);
    }
  };
  addEventListener("keydown", onKey);
  skip.addEventListener("click", () => finish(true));
  intro.addEventListener("click", () => finish(true));
}

// Escribe el texto a la velocidad pedida (ms por letra), como mucho un cambio por fotograma.
function type(node, text, speed) {
  const t0 = performance.now();
  const step = (now) => {
    if (!node.isConnected) return;
    const i = Math.min(text.length, 1 + Math.floor((now - t0) / speed));
    node.textContent = text.slice(0, i);
    if (i < text.length) requestAnimationFrame(step);
  };
  step(t0);
}

// Disolución en píxeles: reutiliza el lienzo principal a dpr=1 y dibuja en dos pasadas (fondo y destello).
function dissolve(intro, c, ctx, center, start, done) {
  const W = innerWidth;
  const H = innerHeight;
  c.className = "intro__tiles";
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const S = W < 640 ? 28 : 44;
  const cols = Math.ceil(W / S);
  const rows = Math.ceil(H / S);
  const maxD = Math.hypot(Math.max(center.x, W - center.x), Math.max(center.y, H - center.y));
  const tiles = [];
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const x = q * S;
      const y = r * S;
      const d = Math.hypot(x + S / 2 - center.x, (y + S / 2 - center.y) * 1.25) / maxD;
      tiles.push({ x, y, delay: d * 340 + Math.random() * 80 });
    }
  const LIFE = 240;
  const glows = [];
  const paint = (t) => {
    ctx.clearRect(0, 0, W, H);
    let alive = false;
    glows.length = 0;
    ctx.fillStyle = BG;
    ctx.globalAlpha = 1;
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const p = (t - tile.delay) / LIFE;
      if (p >= 1) continue;
      alive = true;
      if (p <= 0) {
        ctx.fillRect(tile.x, tile.y, S + 0.5, S + 0.5);
        continue;
      }
      const s = S * (1 - p * p);
      const o = (S - s) * 0.5;
      const rx = tile.x + o;
      const ry = tile.y + o;
      ctx.fillRect(rx, ry, s, s);
      const g = Math.sin(Math.PI * Math.min(p * 1.6, 1));
      if (g > 0.04) glows.push(rx, ry, s, g * 0.85);
    }
    if (glows.length) {
      ctx.fillStyle = ACCENT;
      for (let i = 0; i < glows.length; i += 4) {
        ctx.globalAlpha = glows[i + 3];
        ctx.fillRect(glows[i], glows[i + 1], glows[i + 2], glows[i + 2]);
      }
      ctx.globalAlpha = 1;
    }
    return alive;
  };
  paint(0);
  intro.classList.add("is-leaving");
  start();
  // el reloj de las casillas arranca dos fotogramas después, cuando el fotograma pesado ya está en pantalla
  requestAnimationFrame(() =>
    requestAnimationFrame((t0) => {
      const frame = (now) => {
        if (paint(now - t0)) requestAnimationFrame(frame);
        else done();
      };
      frame(t0);
    }),
  );
}
