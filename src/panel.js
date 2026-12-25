// The side panel: every step of the open report in order. Text steps can go anywhere, and steps can be dragged.
import { getReport, onReport, getPicture, shotsOf, ask, edit } from "./store.js";
import { icon } from "./icons.js";

const $ = (id) => document.getElementById(id);
const pictures = new Map(); // shot id -> picture address
let report = await getReport();
let dragged = null, adding = null, waiting = false; // adding: the place where a text step is being typed

const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
function fail(e) { $("error").textContent = e?.message ?? e ?? ""; $("error").hidden = !$("error").textContent; }
const run = async (job) => { fail(""); try { const r = await job; if (r?.error) fail(r.error); } catch (e) { fail(e); } };

async function picture(id) {
  if (!pictures.has(id)) {
    const blob = await getPicture(id);
    if (blob) pictures.set(id, URL.createObjectURL(blob));
  }
  return pictures.get(id) ?? "";
}

// The gap before step `at`: a line to drop a step on, and a + to write one there.
function gap(at) {
  const g = el("div", { className: "gap" });
  if (adding === at) {
    const input = el("input", { maxLength: 300, placeholder: "Describe a step" });
    input.setAttribute("aria-label", "Describe a step");
    const close = () => { if (adding === at) { adding = null; draw(); } };
    input.onkeydown = (e) => {
      if (e.key === "Escape") close();
      if (e.key !== "Enter" || !input.value.trim()) return;
      adding = null;
      input.blur();
      run(edit("add", { note: input.value.trim(), at }));
    };
    input.onblur = () => { if (!input.value.trim()) close(); };
    g.append(input);
    setTimeout(() => input.focus());
  } else {
    const plus = el("button", { className: "plus", title: "Add a step here", disabled: report.sent > 0 }, icon("plus"));
    plus.setAttribute("aria-label", `Add a step at place ${at + 1}`);
    plus.onclick = () => { adding = at; draw(); };
    g.append(plus);
  }
  return g;
}

function card(x, i) {
  const note = el("textarea", { value: x.note, rows: 1, maxLength: 300, placeholder: x.type === "shot" ? "Add a note" : "Describe a step" });
  note.setAttribute("aria-label", `Text of step ${i + 1}`);
  note.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); note.blur(); } };
  note.onchange = () => run(edit("note", { id: x.id, note: note.value.trim() }));
  const bin = el("button", { className: "quiet square", title: "Delete", disabled: report.sent > 0 }, icon("trash"));
  bin.setAttribute("aria-label", `Delete step ${i + 1}`);
  bin.onclick = () => run(edit("remove", { id: x.id }));
  const grip = el("div", { className: "no", title: "Drag to move", textContent: i + 1 });
  const c = el("section", { className: `step ${x.type}` });
  if (x.type === "shot") {
    const img = el("img", { alt: `Shot at step ${i + 1}`, draggable: false });
    picture(x.id).then((src) => { img.src = src; });
    c.append(img);
  }
  c.append(el("div", { className: "row" }, grip, note, bin));
  c.draggable = !report.sent;
  // Selecting text in the note must not drag the card.
  note.onpointerdown = () => { c.draggable = false; };
  note.onblur = () => { c.draggable = !report.sent; if (waiting) setTimeout(draw); };
  c.ondragstart = (e) => { dragged = x.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i + 1)); setTimeout(() => c.classList.add("gone")); };
  c.ondragend = () => { dragged = null; mark(-1); c.classList.remove("gone"); };
  return c;
}

const mark = (at) => $("list").querySelectorAll(".gap").forEach((g, i) => g.classList.toggle("here", i === at));
// The gap nearest to the pointer.
function place(y) {
  const cards = [...$("list").querySelectorAll(".step")];
  const i = cards.findIndex((c) => { const b = c.getBoundingClientRect(); return y < b.top + b.height / 2; });
  return i < 0 ? cards.length : i;
}
$("list").ondragover = (e) => { if (dragged) { e.preventDefault(); mark(place(e.clientY)); } };
$("list").ondrop = (e) => {
  if (!dragged) return;
  e.preventDefault();
  const from = report.items.findIndex((x) => x.id === dragged), at = place(e.clientY), to = at > from ? at - 1 : at;
  if (to !== from) run(edit("move", { id: dragged, to }));
};

function draw() {
  // Redrawing would take the keyboard away from a note being written: wait until it is done.
  waiting = $("list").contains(document.activeElement) && document.activeElement.matches("textarea");
  if (waiting) return;
  const items = report?.items ?? [], shots = shotsOf(report).length;
  $("count").textContent = report ? `${shots} shot${shots === 1 ? "" : "s"}` : "";
  $("foot").hidden = !report;
  $("none").hidden = items.length > 0;
  $("start").hidden = Boolean(report);
  $("hint").textContent = report ? "Take a shot or write the first step." : "Start a report to capture a flow step by step.";
  $("finish").disabled = !items.length;
  $("list").replaceChildren(...(items.length ? [...items.flatMap((x, i) => [gap(i), card(x, i)]), gap(items.length)] : []));
}

onReport((next) => {
  const more = (next?.items.length ?? 0) > (report?.items.length ?? 0) && next.items.at(-1).id !== report?.items.at(-1)?.id;
  report = next;
  for (const [id, src] of pictures) if (!report?.items.some((x) => x.id === id)) { URL.revokeObjectURL(src); pictures.delete(id); }
  if (!report) adding = null;
  draw();
  if (more) $("list").lastElementChild?.scrollIntoView({ block: "end" });
});
const { id: windowId } = await chrome.windows.getCurrent();
chrome.runtime.onMessage.addListener((m, _sender, reply) => {
  if (m?.windowId !== windowId) return;
  if (m.type === "panelOpen") reply(true);
  if (m.type === "closePanel") window.close();
});
$("form").onsubmit = (e) => {
  e.preventDefault();
  const note = $("text").value.trim();
  if (!note) return;
  $("text").value = "";
  run(edit("add", { note }));
};
$("start").onclick = () => run(ask("startHere")).then(() => { if (!$("error").hidden) { $("hint").textContent = $("error").textContent; } });
$("take").onclick = () => run(ask("takeHere"));
$("finish").onclick = () => run(ask("finish"));
draw();
