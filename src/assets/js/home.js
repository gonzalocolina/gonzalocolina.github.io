// Portada: fondo de red neuronal en canvas, titular letra a letra, texto que se escribe solo
// e inclinación 3D de la tarjeta del resumen. Todo se apaga con ?motion=off.

// Las animaciones se ven siempre; solo se apagan a propósito con ?motion=off (lo pone el <head>).
const reduced = document.documentElement.classList.contains("motion-off");
const fine = matchMedia("(pointer: fine)").matches;
const root = document.documentElement;
const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();

// Con intro, lo que no se ve hasta que la intro se va se prepara durante su pausa (intro:idle), cuando ya no dibuja
// nada: así no compite con sus primeros fotogramas. Crear el contexto del lienzo, por ejemplo, bloquea la página
// mientras el navegador prepara la GPU. Cada tarea va en su propio fotograma (con 100 ms entre una y otra) para que
// la barra de progreso no se pare. Sin intro (o si falla y el <head> la quita), se hace en el momento.
let readyCount = 0;
const ready = (fn) => {
  if (!root.classList.contains("intro-on")) return fn();
  let done = false;
  const delay = 100 * readyCount++;
  const go = () => {
    if (done) return;
    done = true;
    mo.disconnect();
    if (root.classList.contains("intro-on")) setTimeout(fn, delay);
    else fn();
  };
  const mo = new MutationObserver(() => root.classList.contains("intro-on") || go());
  mo.observe(root, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("intro:idle", go, { once: true });
};

// ---------------------------------------------------------------- titular letra a letra
const title = document.querySelector(".hero__title");
if (title && !reduced) ready(() => {
  title.setAttribute("aria-label", title.textContent.replace(/\s+/g, " ").trim());
  let i = 0;
  for (const line of title.querySelectorAll(".line")) {
    const text = line.textContent;
    line.textContent = "";
    line.setAttribute("aria-hidden", "true");
    for (const ch of text) {
      const s = document.createElement("span");
      s.className = "ch";
      s.textContent = ch;
      s.style.setProperty("--i", i++);
      line.append(s);
    }
  }
  title.classList.add("is-split");
});

// ---------------------------------------------------------------- texto que se escribe solo
const typer = document.querySelector(".typer");
if (typer && !reduced) {
  const words = JSON.parse(typer.dataset.words);
  // las frases largas ocupan dos líneas en pantallas estrechas: para que el texto de debajo no salte mientras se
  // escribe, todas las frases están apiladas e invisibles en la misma celda de una rejilla, que toma la altura de la
  // más alta (ver .typer.is-split). Antes se medían con JS, forzando una maquetación por frase y en cada cambio de ancho.
  const out = document.createElement("span");
  out.className = "typer__text";
  out.textContent = typer.textContent;
  ready(() => {
    typer.textContent = "";
    for (const word of words) {
      const s = document.createElement("span");
      s.className = "typer__size";
      s.textContent = word;
      typer.append(s);
    }
    typer.append(out);
    typer.classList.add("is-split");
  });
  let w = 0;
  let n = words[0].length;
  let deleting = true;
  // fuera de la vista no se escribe: cada letra obliga a recalcular la maquetación mientras se lee el resto
  let seen = true;
  let waiting = false;
  if ("IntersectionObserver" in window)
    new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (seen && waiting) {
        waiting = false;
        setTimeout(tick, 300);
      }
    }).observe(typer);
  const tick = () => {
    if (!seen) {
      waiting = true;
      return;
    }
    if (deleting) {
      n--;
      if (n <= 0) {
        deleting = false;
        w = (w + 1) % words.length;
      }
    } else n++;
    out.textContent = words[w].slice(0, Math.max(n, 0));
    let delay = deleting ? 32 : 62;
    if (!deleting && n >= words[w].length) {
      deleting = true;
      delay = 2200;
    } else if (!deleting && n === 0) delay = 300;
    setTimeout(tick, delay);
  };
  // con intro, el texto empieza a cambiar cuando la portada ya está a la vista
  if (root.classList.contains("intro-on")) document.addEventListener("intro:done", () => setTimeout(tick, 2600), { once: true });
  else setTimeout(tick, 4200);
}

// ---------------------------------------------------------------- inclinación 3D y botones magnéticos
if (fine && !reduced) {
  for (const el of document.querySelectorAll("[data-tilt]")) {
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--rx", `${(-y * 7).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${(x * 9).toFixed(2)}deg`);
    });
    el.addEventListener("pointerleave", () => {
      el.style.removeProperty("--rx");
      el.style.removeProperty("--ry");
    });
  }
  for (const el of document.querySelectorAll("[data-magnetic]")) {
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      el.style.translate = `${((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1)}px ${((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1)}px`;
    });
    el.addEventListener("pointerleave", () => (el.style.translate = ""));
  }
}

// ---------------------------------------------------------------- red neuronal de fondo
const canvas = document.querySelector(".hero__canvas");
const hero = canvas?.parentElement;
if (canvas && canvas.getContext) {
  let ctx = null;
  const mouse = { x: -1e4, y: -1e4 };
  let W = 0;
  let H = 0;
  let dpr = 1;
  let nodes = [];
  let raf = 0;
  let visible = true;
  let colors = {};
  const glowEl = hero.querySelector(".hero__glow");
  // durante la intro la red está tapada y con opacidad 0: no se anima hasta que la intro se va
  const introOn = () => root.classList.contains("intro-on");

  const readColors = () => {
    colors = { a: css("--accent"), b: css("--accent-2"), line: css("--net-line"), dot: css("--net-dot") };
  };

  // devuelve false si el tamaño no cambia (en el móvil, la barra del navegador que aparece y desaparece
  // dispara resize sin cambiar la portada, que mide 100svh): así la red no se reinicia ni se recrea el lienzo
  const resize = () => {
    if (!ctx) return false;
    const r = hero.getBoundingClientRect();
    const d = Math.min(devicePixelRatio || 1, 2);
    if (r.width === W && r.height === H && d === dpr) return false;
    dpr = d;
    W = r.width;
    H = r.height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(Math.round((W * H) / 15000), W < 640 ? 38 : 90);
    nodes = Array.from({ length: count }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.28,
      r: Math.random() * 1.4 + 0.8,
      p: Math.random() * Math.PI * 2,
    }));
    placeGlow();
    return true;
  };

  // el brillo de fondo sigue al cursor con retraso, para que no dé tirones.
  // Se mueve con transform respecto a su sitio de partida (75 % 30 %), en su propia capa (ver style.css)
  const glow = { x: null, y: null, tx: null, ty: null };
  const placeGlow = () => {
    if (glow.x === null || !glowEl) return;
    glowEl.style.setProperty("--gx", `${(glow.x - W * 0.75).toFixed(1)}px`);
    glowEl.style.setProperty("--gy", `${(glow.y - H * 0.3).toFixed(1)}px`);
  };
  const moveGlow = () => {
    if (glow.tx === null) return;
    if (glow.x === null) {
      glow.x = glow.tx;
      glow.y = glow.ty;
    }
    const dx = glow.tx - glow.x;
    const dy = glow.ty - glow.y;
    if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
    glow.x += dx * 0.04;
    glow.y += dy * 0.04;
    placeGlow();
  };

  const LINK = 140;
  // La red se desvanece hacia los bordes con la misma elipse que antes hacía un mask-image en el CSS
  // (radial-gradient(ellipse 80% 75% at 60% 45%, #000 30%, transparent 100%)), pero aplicada al dibujar cada nodo
  // y cada línea: la máscara obligaba a la GPU a recomponer todo el lienzo con ella en cada fotograma.
  const fade = (x, y) => {
    const dx = (x - W * 0.6) / (W * 0.8);
    const dy = (y - H * 0.45) / (H * 0.75);
    const d = Math.sqrt(dx * dx + dy * dy);
    return d <= 0.3 ? 1 : d >= 1 ? 0 : (1 - d) / 0.7;
  };
  const draw = (t = 0) => {
    ctx.clearRect(0, 0, W, H);
    moveGlow();
    for (const n of nodes) {
      if (!reduced) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < -20) n.x = W + 20;
        else if (n.x > W + 20) n.x = -20;
        if (n.y < -20) n.y = H + 20;
        else if (n.y > H + 20) n.y = -20;
        // el cursor atrae ligeramente a los nodos cercanos
        const dx = mouse.x - n.x;
        const dy = mouse.y - n.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 200 * 200) {
          n.x += dx * 0.004;
          n.y += dy * 0.004;
        }
      }
    }
    ctx.lineWidth = 1;
    // asignar un color obliga al lienzo a interpretarlo: solo se hace cuando cambia
    let stroke = null;
    let fill = null;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > LINK * LINK) continue;
        const m = fade((a.x + b.x) / 2, (a.y + b.y) / 2);
        if (m === 0) continue;
        const k = (1 - Math.sqrt(d2) / LINK) * m;
        const mx = (a.x + b.x) / 2 - mouse.x;
        const my = (a.y + b.y) / 2 - mouse.y;
        const near = mx * mx + my * my < 180 * 180;
        const s = near ? colors.a : colors.line;
        if (s !== stroke) ctx.strokeStyle = stroke = s;
        ctx.globalAlpha = k * (near ? 0.75 : 0.5);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    for (const n of nodes) {
      const m = fade(n.x, n.y);
      if (m === 0) continue;
      const dx = n.x - mouse.x;
      const dy = n.y - mouse.y;
      const near = dx * dx + dy * dy < 180 * 180;
      const pulse = 0.6 + 0.4 * Math.sin(t / 900 + n.p);
      ctx.globalAlpha = (near ? 1 : 0.35 + 0.45 * pulse) * m;
      const f = near ? colors.b : colors.dot;
      if (f !== fill) ctx.fillStyle = fill = f;
      ctx.beginPath();
      ctx.arc(n.x, n.y, near ? n.r + 1 : n.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!reduced && visible && !introOn()) raf = requestAnimationFrame(draw);
  };

  const start = () => {
    cancelAnimationFrame(raf);
    if (!ctx || introOn()) return;
    raf = requestAnimationFrame(draw);
  };

  ready(() => {
    ctx = canvas.getContext("2d");
    readColors();
    resize();
    // con intro, el primer fotograma se pinta ya (tapado) y la animación espera a que la intro se vaya
    if (introOn()) {
      draw();
      // la intro (o el <head>, si algo falla) quita la clase justo cuando la portada empieza a verse
      const mo = new MutationObserver(() => {
        if (introOn()) return;
        mo.disconnect();
        start();
      });
      mo.observe(root, { attributes: true, attributeFilter: ["class"] });
    } else start();
  });

  let rt;
  addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (resize() && reduced) draw();
    }, 150);
  });
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
    if (!reduced) {
      glow.tx = mouse.x;
      glow.ty = mouse.y;
    }
  });
  hero.addEventListener("pointerleave", () => {
    mouse.x = mouse.y = -1e4;
  });
  // se pausa fuera de la vista o con la pestaña oculta
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting && !document.hidden;
    if (visible && !reduced) start();
  }).observe(hero);
  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    if (visible && !reduced) start();
  });
  // el tema cambia los colores
  new MutationObserver(() => {
    if (!ctx) return;
    readColors();
    if (reduced) draw();
  }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
}
