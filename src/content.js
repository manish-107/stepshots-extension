// Runs in the page while a report is open: the floating bar, the drawing screen, and the list of clicks
// between two shots. Everything it draws is in a closed shadow root, so the page's styles don't reach it.
(() => {
  if (globalThis.__stepshots) { globalThis.__stepshots.refresh(); return; }

  // White by default, dark when the system is: the same colours as ui.css.
  const CSS = `
    :host { all: initial; color-scheme: light dark;
      --bg: light-dark(#ffffff, #161618); --soft: light-dark(#f4f4f5, #26262a); --stage: light-dark(#ececef, #0d0d0e); --line: light-dark(#e6e6e9, #303035);
      --ink: light-dark(#18181b, #f4f4f5); --muted: light-dark(#6b6b74, #a0a0aa); --on-ink: light-dark(#ffffff, #18181b); --ring: light-dark(#18181b26, #f4f4f533); }
    * { box-sizing: border-box; font: 500 13px/1.4 system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
    [hidden] { display: none !important; }
    svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; flex: none; display: block; }
    button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 12px; border: 0; border-radius: 9px;
      background: transparent; color: var(--ink); white-space: nowrap; cursor: pointer; transition: background .12s, opacity .12s; }
    button:hover:not(:disabled) { background: var(--soft); }
    button.main { background: var(--ink); color: var(--on-ink); padding: 0 14px; }
    button.main:hover:not(:disabled) { background: var(--ink); opacity: .86; }
    button.on { background: var(--soft); box-shadow: inset 0 0 0 1px var(--line); }
    button.tool:not(.on) { color: var(--muted); }
    button:disabled { opacity: .4; cursor: default; }
    button:focus-visible { outline: 0; box-shadow: 0 0 0 3px var(--ring), inset 0 0 0 1px var(--ink); }
    .float { background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 14px; padding: 5px; display: flex; align-items: center; gap: 3px;
      box-shadow: 0 1px 2px #0000000f, 0 8px 28px #00000024; }
    .bar { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; user-select: none; }
    .grip { cursor: grab; height: 34px; padding: 0 12px 0 10px; display: flex; gap: 8px; align-items: center; white-space: nowrap; touch-action: none; font-variant-numeric: tabular-nums; }
    .grip:active { cursor: grabbing; }
    .dot { width: 8px; height: 8px; border-radius: 4px; background: #e5484d; }
    .say { position: fixed; right: 20px; bottom: 78px; max-width: 300px; padding: 10px 14px; z-index: 2147483647; border-radius: 12px; background: var(--ink); color: var(--on-ink); box-shadow: 0 8px 28px #00000024; }
    .draw { outline: 0; position: fixed; inset: 0; background: var(--stage); display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 14px; z-index: 2147483647; }
    .draw .float { flex-wrap: wrap; justify-content: center; max-width: 100%; }
    .sep { width: 1px; height: 18px; background: var(--line); margin: 0 4px; }
    .stage { flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
    canvas { max-width: 100%; max-height: 100%; cursor: crosshair; border-radius: 10px; touch-action: none; box-shadow: 0 1px 3px #0000001f, 0 12px 40px #0000001f; }
    .foot { width: min(620px, 100%); }
    .foot input { flex: 1; min-width: 140px; height: 34px; padding: 0 10px; border: 0; background: transparent; color: var(--ink); outline: 0; font-weight: 400; }
    .foot:focus-within { border-color: var(--ink); }
    ::placeholder { color: var(--muted); opacity: .8; }
    .word { position: fixed; min-width: 170px; height: 34px; padding: 0 10px; border: 2px solid #e5484d; border-radius: 8px; background: #fff; color: #c62a2f; font-size: 15px; font-weight: 600; outline: 0; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
  `;
  const ICONS = {
    Shot: "M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM12 9a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7",
    Box: "M6 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", Arrow: "M6 18L18 6M9 6h9v9",
    Pen: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3", Text: "M5 6h14M12 6v13", Hide: "M3 3l18 18M10 6a9 9 0 0 1 11 6 13 13 0 0 1-2.5 3.8M6.5 7.5A13 13 0 0 0 3 12a9.5 9.5 0 0 0 13 5",
    Undo: "M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3",
  };
  const RED = "#e5484d";

  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet(); // a <style> tag could be blocked by the page's security rules
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];
  document.documentElement.append(host);
  // Typing here must not trigger the page's own shortcuts.
  for (const type of ["keydown", "keyup", "keypress"]) host.addEventListener(type, (e) => e.stopPropagation());

  const el = (tag, props = {}, ...children) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children);
    return e;
  };
  const icon = (name) => {
    const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", ICONS[name]);
    svg.append(path);
    return svg;
  };
  // After the extension is reloaded, old pages can no longer reach it.
  const ask = async (type, data = {}) => {
    try { return (await chrome.runtime.sendMessage({ type, ...data })) ?? {}; }
    catch { return { error: "StepShots was updated. Reload this page." }; }
  };

  // ---- the bar ----
  const count = el("span", { textContent: "0 shots" });
  const grip = el("div", { className: "grip", title: "Drag to move" }, el("span", { className: "dot" }), count);
  const take = el("button", { className: "main" }, icon("Shot"), "Take shot");
  const finish = el("button", { textContent: "Finish" });
  const bar = el("div", { className: "bar float" }, grip, take, finish);
  const say = el("div", { className: "say", hidden: true });
  root.append(bar, say);

  let sayTimer;
  function tell(text) {
    say.textContent = text;
    say.hidden = false;
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => { say.hidden = true; }, 4000);
  }
  function setCount(n) { count.textContent = `${n} shot${n === 1 ? "" : "s"}`; finish.disabled = !n; }

  grip.addEventListener("pointerdown", (e) => {
    const box = bar.getBoundingClientRect(), dx = e.clientX - box.left, dy = e.clientY - box.top;
    grip.setPointerCapture(e.pointerId);
    const move = (m) => {
      const x = Math.min(Math.max(0, m.clientX - dx), innerWidth - box.width), y = Math.min(Math.max(0, m.clientY - dy), innerHeight - box.height);
      Object.assign(bar.style, { left: `${x}px`, top: `${y}px`, right: "auto", bottom: "auto" });
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("lostpointercapture", () => grip.removeEventListener("pointermove", move), { once: true });
  });

  // ---- clicks between shots: what was pressed, never what was typed ----
  // Each one is saved at once: the click may be the one that leaves this page.
  function onClick(e) {
    if (e.composedPath().includes(host)) return;
    const t = e.target instanceof Element ? e.target.closest("button, a, input, select, textarea, label, [role], summary") : null;
    if (!t) return;
    const field = t.matches("input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]), select, textarea");
    const name = t.getAttribute("aria-label") || (field ? t.labels?.[0]?.innerText || t.getAttribute("placeholder") || t.getAttribute("name")
      : t.innerText || t.labels?.[0]?.innerText || t.getAttribute("title") || (t.matches("[type=submit], [type=button]") ? t.getAttribute("value") : ""));
    const text = (name || "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!text) return;
    ask("step", { step: field ? `Clicked the "${text}" field` : `Clicked "${text}"` });
  }
  document.addEventListener("click", onClick, true);

  // ---- taking and drawing on a shot ----
  let busy = false;
  take.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    host.style.visibility = "hidden"; // keep the bar out of the picture
    bar.hidden = say.hidden = true;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 60));
    const r = await ask("capture");
    host.style.visibility = "";
    if (r.picture) await draw(r.picture).catch((e) => tell(`Couldn't open the picture: ${e.message}`));
    else tell(r.error ?? "Couldn't take the shot.");
    bar.hidden = false;
    busy = false;
  });
  finish.addEventListener("click", async () => {
    const r = await ask("finish");
    if (r.error) tell(r.error);
  });

  function bitmap(dataUrl) {
    const raw = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
    return createImageBitmap(new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: "image/png" }));
  }

  async function draw(dataUrl) {
    const image = await bitmap(dataUrl);
    const canvas = el("canvas", { width: image.width, height: image.height });
    const g = canvas.getContext("2d");
    const unit = Math.max(1, image.width / 1400); // line and text size follow the picture's size
    const marks = [];
    let tool = "Box", live = null;

    const paint = () => {
      g.drawImage(image, 0, 0);
      for (const m of live ? [...marks, live] : marks) {
        g.strokeStyle = g.fillStyle = RED;
        g.lineWidth = 4 * unit;
        g.lineCap = g.lineJoin = "round";
        if (m.tool === "Box") g.strokeRect(m.x, m.y, m.x2 - m.x, m.y2 - m.y);
        else if (m.tool === "Hide") { g.fillStyle = "#101114"; g.fillRect(m.x, m.y, m.x2 - m.x, m.y2 - m.y); }
        else if (m.tool === "Arrow") {
          const a = Math.atan2(m.y2 - m.y, m.x2 - m.x), h = 18 * unit;
          g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x2, m.y2);
          g.moveTo(m.x2 - h * Math.cos(a - 0.5), m.y2 - h * Math.sin(a - 0.5)); g.lineTo(m.x2, m.y2);
          g.lineTo(m.x2 - h * Math.cos(a + 0.5), m.y2 - h * Math.sin(a + 0.5)); g.stroke();
        } else if (m.tool === "Pen") {
          g.beginPath(); m.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
        } else if (m.tool === "Text") {
          g.font = `600 ${22 * unit}px system-ui, sans-serif`;
          g.textBaseline = "top";
          const w = g.measureText(m.text).width, p = 7 * unit;
          g.fillStyle = "#fff"; g.fillRect(m.x, m.y, w + p * 2, 26 * unit + p);
          g.fillStyle = "#c62a2f"; g.fillText(m.text, m.x + p, m.y + p * 0.7);
        }
      }
    };

    const note = el("input", { placeholder: "Add a note (optional)", maxLength: 300 });
    const tools = ["Box", "Arrow", "Pen", "Text", "Hide"].map((name) =>
      el("button", { className: "tool", value: name, title: name === "Hide" ? "Cover private details (H)" : `${name} (${name[0]})` }, icon(name), name));
    const pick = (name) => { tool = name; tools.forEach((b) => { b.classList.toggle("on", b.value === name); b.setAttribute("aria-pressed", b.value === name); }); };
    const undo = el("button", { className: "tool", title: "Undo (Ctrl+Z)" }, icon("Undo"), "Undo");
    const cancel = el("button", { textContent: "Cancel" });
    const done = el("button", { className: "main", textContent: "Done" });
    const stage = el("div", { className: "stage" }, canvas);
    const screen = el("div", { className: "draw", tabIndex: -1 }, el("div", { className: "float" }, ...tools, el("span", { className: "sep" }), undo), stage,
      el("div", { className: "float foot" }, note, cancel, done));
    tools.forEach((b) => b.addEventListener("click", () => pick(b.value)));
    const undoLast = () => { marks.pop(); paint(); };
    undo.addEventListener("click", undoLast);
    screen.addEventListener("keydown", (e) => {
      if (e.target.matches("input")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undoLast(); return; }
      const name = { b: "Box", a: "Arrow", p: "Pen", t: "Text", h: "Hide" }[e.key.toLowerCase()];
      if (name && !e.ctrlKey && !e.metaKey && !e.altKey) pick(name);
      if (e.key === "Escape" && !marks.length) cancel.click(); // never throws a drawing away
    });
    pick("Box");
    root.append(screen);
    screen.focus({ preventScroll: true });
    paint();

    const at = (e) => {
      const b = canvas.getBoundingClientRect();
      return [(e.clientX - b.left) * (canvas.width / b.width), (e.clientY - b.top) * (canvas.height / b.height)];
    };
    let word = null;
    const writeWord = () => {
      if (!word) return;
      const { input, x, y } = word;
      word = null;
      const text = input.value.trim();
      input.remove();
      if (text) { marks.push({ tool: "Text", x, y, text }); paint(); }
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      const [x, y] = at(e);
      if (word) return writeWord();
      screen.focus({ preventScroll: true });
      if (tool === "Text") {
        const input = el("input", { className: "word", maxLength: 120 });
        Object.assign(input.style, { left: `${Math.min(e.clientX, innerWidth - 180)}px`, top: `${e.clientY}px` });
        input.addEventListener("keydown", (k) => { if (k.key === "Enter") writeWord(); else if (k.key === "Escape") { input.value = ""; writeWord(); } });
        input.addEventListener("blur", writeWord);
        word = { input, x, y };
        screen.append(input);
        input.focus();
        return;
      }
      canvas.setPointerCapture(e.pointerId);
      live = tool === "Pen" ? { tool, points: [[x, y]] } : { tool, x, y, x2: x, y2: y };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!live) return;
      const [x, y] = at(e);
      if (live.points) live.points.push([x, y]); else { live.x2 = x; live.y2 = y; }
      paint();
    });
    const drop = () => {
      if (!live) return;
      if (live.points ? live.points.length > 2 : Math.hypot(live.x2 - live.x, live.y2 - live.y) > 6 * unit) marks.push(live);
      live = null;
      paint();
    };
    canvas.addEventListener("pointerup", drop);
    canvas.addEventListener("pointercancel", drop);

    await new Promise((close) => {
      cancel.addEventListener("click", close);
      note.addEventListener("keydown", (e) => { if (e.key === "Enter") done.click(); });
      done.addEventListener("click", async () => {
        writeWord();
        done.disabled = true;
        const r = await ask("shot", { picture: encode(canvas), note: note.value.trim(), width: canvas.width, height: canvas.height });
        if (r.error) { done.disabled = false; tell(r.error); return; }
        setCount(r.count);
        close();
      });
    });
    screen.remove();
    image.close();
  }

  // PNG keeps text sharp. Large pictures become JPEG, scaled down only if they are still too big for Discord.
  function encode(canvas) {
    const png = canvas.toDataURL("image/png");
    if (png.length < 2.5e6) return png;
    for (const max of [canvas.width, 2400, 1600]) {
      const scale = Math.min(1, max / canvas.width);
      const c = el("canvas", { width: Math.round(canvas.width * scale), height: Math.round(canvas.height * scale) });
      c.getContext("2d").drawImage(canvas, 0, 0, c.width, c.height);
      const jpg = c.toDataURL("image/jpeg", 0.9);
      if (jpg.length < 5e6 || max === 1600) return jpg;
    }
  }

  function remove() {
    host.remove();
    document.removeEventListener("click", onClick, true);
    chrome.runtime.onMessage.removeListener(onMessage);
    delete globalThis.__stepshots;
  }
  function onMessage(m) {
    if (m?.type === "gone") remove();
    if (m?.type === "count") setCount(m.count);
  }
  chrome.runtime.onMessage.addListener(onMessage);

  async function refresh() {
    const s = await ask("state");
    if (s.active) setCount(s.count); else if (!s.error) remove();
  }
  globalThis.__stepshots = { refresh };
  refresh();
})();
