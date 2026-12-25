// Runs in the page while a report is open: the floating bar, the drawing screen, and the list of clicks
// between two shots. Everything it draws is in a closed shadow root, so the page's styles don't reach it.
(() => {
  if (globalThis.__stepshots) { globalThis.__stepshots.refresh(); return; }

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, sans-serif; }
    [hidden] { display: none !important; }
    button { border: 0; border-radius: 7px; height: 32px; padding: 0 12px; font-size: 13px; cursor: pointer; background: #2c2e31; color: #eeeeef; }
    button:hover { background: #3a3d41; }
    button:focus-visible, input:focus-visible { outline: 2px solid #96b2d7; outline-offset: 1px; }
    button.main { background: #eeeeef; color: #17191d; font-weight: 600; }
    button.main:hover { background: #fff; }
    button.on { background: #96b2d7; color: #101114; }
    button:disabled { opacity: .5; cursor: default; }
    .bar { position: fixed; right: 20px; bottom: 20px; display: flex; align-items: center; gap: 6px; padding: 7px; border-radius: 12px;
      background: #17191d; border: 1px solid #3a3d41; box-shadow: 0 6px 24px rgba(0,0,0,.35); color: #eeeeef; z-index: 2147483647; user-select: none; }
    .grip { cursor: grab; padding: 6px 6px 6px 8px; font-size: 13px; display: flex; gap: 7px; align-items: center; white-space: nowrap; touch-action: none; }
    .dot { width: 8px; height: 8px; border-radius: 4px; background: #e5484d; }
    .say { position: fixed; right: 20px; bottom: 76px; max-width: 320px; padding: 9px 12px; border-radius: 9px; background: #17191d; color: #eeeeef;
      border: 1px solid #3a3d41; font-size: 13px; z-index: 2147483647; }
    .draw { position: fixed; inset: 0; background: #101114; display: flex; flex-direction: column; z-index: 2147483647; }
    .tools { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 14px; align-items: center; border-bottom: 1px solid #2c2e31; }
    .tools input { flex: 1; min-width: 160px; height: 32px; padding: 0 10px; border-radius: 7px; border: 1px solid #3a3d41; background: #17191d; color: #eeeeef; font-size: 13px; }
    .stage { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 16px; position: relative; }
    canvas { max-width: 100%; max-height: 100%; cursor: crosshair; border-radius: 6px; touch-action: none; }
    .word { position: fixed; min-width: 160px; height: 32px; padding: 0 8px; border: 2px solid #e5484d; border-radius: 6px; background: #fff; color: #c62a2f; font-size: 15px; font-weight: 600; }
  `;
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
  // After the extension is reloaded, old pages can no longer reach it.
  const ask = async (type, data = {}) => {
    try { return (await chrome.runtime.sendMessage({ type, ...data })) ?? {}; }
    catch { return { error: "StepShots was updated. Reload this page." }; }
  };

  // ---- the bar ----
  const count = el("span", { textContent: "0 shots" });
  const grip = el("div", { className: "grip", title: "Drag to move" }, el("span", { className: "dot" }), count);
  const take = el("button", { className: "main", textContent: "Take shot" });
  const finish = el("button", { textContent: "Finish" });
  const bar = el("div", { className: "bar" }, grip, take, finish);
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

    const note = el("input", { placeholder: "What should we notice here? (optional)", maxLength: 300 });
    const tools = ["Box", "Arrow", "Pen", "Text", "Hide"].map((name) => el("button", { textContent: name, title: name === "Hide" ? "Cover private details" : "" }));
    const pick = (name) => { tool = name; tools.forEach((b) => b.classList.toggle("on", b.textContent === name)); };
    const undo = el("button", { textContent: "Undo" });
    const cancel = el("button", { textContent: "Cancel" });
    const done = el("button", { className: "main", textContent: "Done" });
    const stage = el("div", { className: "stage" }, canvas);
    const screen = el("div", { className: "draw" }, el("div", { className: "tools" }, ...tools, undo, note, cancel, done), stage);
    tools.forEach((b) => b.addEventListener("click", () => pick(b.textContent)));
    undo.addEventListener("click", () => { marks.pop(); paint(); });
    pick("Box");
    root.append(screen);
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
