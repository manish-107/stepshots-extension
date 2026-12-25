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
    Move: "M5 3l14 8-6 1.5L10 19z", Trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", Steps: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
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
  const list = el("button", { title: "Show all steps in the side panel" }, icon("Steps"), "Steps");
  const bar = el("div", { className: "bar float" }, grip, take, list, finish);
  const say = el("div", { className: "say", hidden: true });
  root.append(bar, say);

  let sayTimer;
  function tell(text) {
    say.textContent = text;
    say.hidden = false;
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => { say.hidden = true; }, 4000);
  }
  function setCount(r) { count.textContent = `${r.count} shot${r.count === 1 ? "" : "s"}`; finish.disabled = !r.items; }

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
    ask("click", { text: field ? `Clicked the "${text}" field` : `Clicked "${text}"` });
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
  list.addEventListener("click", async () => {
    const r = await ask("panel");
    if (r.error) tell("Couldn't open the side panel. Open it from the StepShots button.");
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
    let marks = [], tool = "Box", live = null, picked = null, drag = null;
    const before = []; // the marks before each change, for Undo
    const keep = () => { before.push(JSON.stringify(marks)); };

    // A mark is { tool, points: [[x, y], …] }: two corners, two ends, a line, or where the text starts.
    const ends = (m) => [...m.points[0], ...m.points.at(-1)];
    const textFont = `600 ${22 * unit}px system-ui, sans-serif`;
    function box(m) {
      if (m.tool === "Text") { g.font = textFont; const [x, y] = m.points[0]; return [x, y, x + g.measureText(m.text).width + 14 * unit, y + 33 * unit]; }
      const xs = m.points.map((p) => p[0]), ys = m.points.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    // The small squares that resize a picked mark: which point each one moves, for x and for y.
    function handles(m) {
      if (m.tool === "Arrow") return m.points.map(([x, y], i) => ({ x, y, ix: i, iy: i }));
      if (m.tool !== "Box" && m.tool !== "Hide") return [];
      return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([ix, iy]) => ({ x: m.points[ix][0], y: m.points[iy][1], ix, iy }));
    }
    const toLine = (px, py, [ax, ay], [bx, by]) => {
      const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(px - ax - t * dx, py - ay - t * dy);
    };
    // With a drawing tool a box is grabbed by its edge, so you can still draw inside it. Move grabs it anywhere.
    function hit(m, x, y) {
      const near = 9 * unit, [l, t, r, b] = box(m);
      if (x < l - near || x > r + near || y < t - near || y > b + near) return false;
      if (m.tool === "Text" || m.tool === "Hide" || (m.tool === "Box" && (tool === "Move" || m === picked))) return true;
      if (m.tool === "Box") return x < l + near || x > r - near || y < t + near || y > b - near;
      return m.points.some((p, i) => i && toLine(x, y, m.points[i - 1], p) < near);
    }
    const find = (x, y) => marks.findLast((m) => hit(m, x, y)) ?? null;
    const findHandle = (x, y) => (picked ? handles(picked).find((h) => Math.hypot(h.x - x, h.y - y) < 11 * unit) : null) ?? null;

    function paint(clean = false) {
      g.drawImage(image, 0, 0);
      for (const m of live ? [...marks, live] : marks) {
        const [x, y, x2, y2] = ends(m);
        g.strokeStyle = g.fillStyle = RED;
        g.lineWidth = 4 * unit;
        g.lineCap = g.lineJoin = "round";
        if (m.tool === "Box") g.strokeRect(x, y, x2 - x, y2 - y);
        else if (m.tool === "Hide") { g.fillStyle = "#18181b"; g.fillRect(x, y, x2 - x, y2 - y); }
        else if (m.tool === "Arrow") {
          const a = Math.atan2(y2 - y, x2 - x), h = 18 * unit;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2);
          g.moveTo(x2 - h * Math.cos(a - 0.5), y2 - h * Math.sin(a - 0.5)); g.lineTo(x2, y2);
          g.lineTo(x2 - h * Math.cos(a + 0.5), y2 - h * Math.sin(a + 0.5)); g.stroke();
        } else if (m.tool === "Pen") {
          g.beginPath(); m.points.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke();
        } else {
          const [l, t, r, b] = box(m);
          g.font = textFont;
          g.textBaseline = "middle";
          g.fillStyle = "#fff"; g.beginPath(); g.roundRect(l, t, r - l, b - t, 6 * unit); g.fill();
          g.fillStyle = "#c62a2f"; g.fillText(m.text, l + 7 * unit, (t + b) / 2 + unit);
        }
      }
      if (clean || !picked) return;
      const gap = 7 * unit, [l, t, r, b] = box(picked);
      g.lineWidth = 1.5 * unit;
      g.strokeStyle = "#2f7df6";
      if (picked.tool !== "Arrow") { g.setLineDash([5 * unit, 4 * unit]); g.strokeRect(l - gap, t - gap, r - l + gap * 2, b - t + gap * 2); g.setLineDash([]); }
      for (const h of handles(picked)) {
        g.beginPath(); g.arc(h.x, h.y, 6 * unit, 0, 7); g.fillStyle = "#fff"; g.fill(); g.stroke();
      }
    }

    const note = el("input", { placeholder: "Add a note (optional)", maxLength: 300 });
    const tools = ["Move", "Box", "Arrow", "Pen", "Text", "Hide"].map((name) =>
      el("button", { className: "tool", value: name, title: { Hide: "Cover private details (H)", Move: "Move or resize a mark (V)" }[name] ?? `${name} (${name[0]})` }, icon(name), name));
    const pick = (name) => { tool = name; tools.forEach((b) => { b.classList.toggle("on", b.value === name); b.setAttribute("aria-pressed", b.value === name); }); };
    const undo = el("button", { className: "tool", title: "Undo (Ctrl+Z)" }, icon("Undo"), "Undo");
    const erase = el("button", { className: "tool", title: "Delete the picked mark (Delete)", disabled: true }, icon("Trash"), "Delete");
    const cancel = el("button", { textContent: "Cancel" });
    const done = el("button", { className: "main", textContent: "Done" });
    const stage = el("div", { className: "stage" }, canvas);
    const screen = el("div", { className: "draw", tabIndex: -1 }, el("div", { className: "float" }, ...tools, el("span", { className: "sep" }), undo, erase), stage,
      el("div", { className: "float foot" }, note, cancel, done));
    const focusScreen = () => screen.focus({ preventScroll: true }); // or the page would hear the shortcuts
    const select = (m) => { picked = m; erase.disabled = !m; paint(); };
    const undoLast = () => { if (before.length) { marks = JSON.parse(before.pop()); select(null); } };
    const eraseIt = () => { if (picked) { keep(); marks = marks.filter((m) => m !== picked); select(null); focusScreen(); } };
    const shift = (m, dx, dy) => { m.points = m.points.map(([x, y]) => [x + dx, y + dy]); };
    tools.forEach((b) => b.addEventListener("click", () => pick(b.value)));
    undo.addEventListener("click", undoLast);
    erase.addEventListener("click", eraseIt);
    screen.addEventListener("keydown", (e) => {
      if (e.target.matches("input")) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === "z") { e.preventDefault(); undoLast(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const name = { v: "Move", b: "Box", a: "Arrow", p: "Pen", t: "Text", h: "Hide" }[key];
      const by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
      if (name) pick(name);
      else if (key === "delete" || key === "backspace") { e.preventDefault(); eraseIt(); }
      else if (by && picked) {
        e.preventDefault();
        if (!e.repeat) keep();
        const n = (e.shiftKey ? 10 : 2) * unit;
        shift(picked, by[0] * n, by[1] * n);
        paint();
      } else if (key === "escape") { if (picked) select(null); else if (!marks.length) cancel.click(); } // never throws a drawing away
    });
    pick("Box");
    root.append(screen);
    focusScreen();
    paint();

    const at = (e) => {
      const b = canvas.getBoundingClientRect();
      return [(e.clientX - b.left) * (canvas.width / b.width), (e.clientY - b.top) * (canvas.height / b.height)];
    };
    let word = null; // the text being typed: { input, point, old: the mark it changes }
    const writeWord = () => {
      if (!word) return;
      const { input, point, old } = word;
      word = null;
      const text = input.value.trim();
      input.remove();
      if (text && text !== old?.text) { keep(); if (old) old.text = text; else marks.push({ tool: "Text", points: [point], text }); }
      paint();
    };
    const typeAt = (point, old) => {
      const b = canvas.getBoundingClientRect(), k = b.width / canvas.width;
      const input = el("input", { className: "word", maxLength: 120, value: old?.text ?? "" });
      Object.assign(input.style, { left: `${Math.min(b.left + point[0] * k, innerWidth - 180)}px`, top: `${b.top + point[1] * k}px` });
      input.addEventListener("keydown", (e) => { 
        if (e.key === "Escape") input.value = "";
        else if (e.key !== "Enter") return;
        writeWord();
        focusScreen();
      });
      input.addEventListener("blur", writeWord);
      word = { input, point, old };
      screen.append(input);
      input.focus();
      input.select();
    };
    canvas.addEventListener("dblclick", (e) => { const m = find(...at(e)); if (m?.tool === "Text") typeAt(m.points[0], m); });
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      const [x, y] = at(e);
      focusScreen();
      if (word) return writeWord();
      const handle = findHandle(x, y), m = handle ? picked : find(x, y);
      if (m) {
        drag = { handle, x, y, was: JSON.stringify(marks), moved: false };
        select(m);
      } else {
        select(null);
        if (tool === "Move") return;
        if (tool === "Text") return typeAt([x, y]);
        live = { tool, points: tool === "Pen" ? [[x, y]] : [[x, y], [x, y]] };
      }
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      const [x, y] = at(e);
      if (drag) {
        if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 3 * unit) return;
        if (!drag.moved) { before.push(drag.was); drag.moved = true; }
        if (drag.handle) { picked.points[drag.handle.ix][0] = x; picked.points[drag.handle.iy][1] = y; }
        else shift(picked, x - drag.x, y - drag.y);
        drag.x = x; drag.y = y;
        paint();
      } else if (live) {
        if (live.tool === "Pen") live.points.push([x, y]); else live.points[1] = [x, y];
        paint();
      } else canvas.style.cursor = findHandle(x, y) ? "pointer" : find(x, y) ? "move" : tool === "Move" ? "default" : tool === "Text" ? "text" : "crosshair";
    });
    const drop = () => {
      drag = null;
      if (!live) return;
      const [x, y, x2, y2] = ends(live), made = live;
      live = null;
      if (made.tool === "Pen" ? made.points.length > 2 : Math.hypot(x2 - x, y2 - y) > 6 * unit) { keep(); marks.push(made); select(made); }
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
        paint(true); // without the handles
        const r = await ask("shot", { picture: encode(canvas), note: note.value.trim(), width: canvas.width, height: canvas.height });
        if (r.error) { done.disabled = false; paint(); tell(r.error); return; }
        setCount(r);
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
    if (m?.type === "count") setCount(m);
    if (m?.type === "take") take.click();
  }
  chrome.runtime.onMessage.addListener(onMessage);

  async function refresh() {
    const s = await ask("state");
    if (s.active) setCount(s); else if (!s.error) remove();
  }
  globalThis.__stepshots = { refresh };
  refresh();
})();
