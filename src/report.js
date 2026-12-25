import { getReport, onReport, getSettings, getPicture, shotsOf, ask, edit } from "./store.js";
import { icon } from "./icons.js";
import { WEBHOOK, send } from "./discord.js";

const $ = (id) => document.getElementById(id);
const say = (text, bad = false) => { $("status").textContent = text; $("status").className = bad ? "error" : "muted"; };

let report = await getReport();
const pictures = new Map();
let sending = false;

const save = (op, data) => edit(op, data).catch((e) => say(e.message, true));

function stepCard(x, i) {
  const card = document.createElement("section");
  card.className = `shot ${x.type}`;
  const div = (name, ...children) => { const d = document.createElement("div"); d.className = name; d.append(...children); return d; };
  const note = document.createElement("input");
  note.value = x.note;
  note.maxLength = 300;
  note.placeholder = x.type === "shot" ? "Add a note" : "Describe a step";
  note.setAttribute("aria-label", `Text of step ${i + 1}`);
  note.onchange = () => save("note", { id: x.id, note: note.value.trim() });
  const button = (name, label, run, off) => {
    const b = document.createElement("button");
    b.className = "quiet square";
    b.append(icon(name));
    b.title = label;
    b.setAttribute("aria-label", `${label}, step ${i + 1}`);
    b.disabled = off;
    b.onclick = run;
    return b;
  };
  const locked = report.sent > 0, last = report.items.length - 1; // part of it is in Discord already: the order must stay
  const tools = last > 0 ? [button("up", "Move up", () => save("move", { id: x.id, to: i - 1 }), locked || i === 0), button("down", "Move down", () => save("move", { id: x.id, to: i + 1 }), locked || i === last)] : [];
  const body = div("body", div("row", div("no", String(i + 1)), div("grow", note), ...tools, button("trash", "Delete", () => save("remove", { id: x.id }), locked)));
  if (x.type === "shot") {
    const img = document.createElement("img");
    img.alt = `Shot at step ${i + 1}`;
    if (pictures.has(x.id)) { img.src = URL.createObjectURL(pictures.get(x.id)); img.onload = () => URL.revokeObjectURL(img.src); }
    card.append(div("view", img));
    const info = [x.url, ...x.clicks].filter(Boolean).join(" · ");
    if (info) body.append(div("info muted small", info));
  }
  card.append(body);
  return card;
}

async function loadPictures() {
  for (const x of shotsOf(report)) {
    if (pictures.has(x.id)) continue;
    const blob = await getPicture(x.id);
    if (blob) pictures.set(x.id, blob);
  }
}

function draw() {
  $("page").hidden = $("bar").hidden = !report;
  $("empty").hidden = Boolean(report);
  if (!report) return;
  const shots = shotsOf(report).length, steps = report.items.length;
  $("sub").textContent = `${steps} step${steps === 1 ? "" : "s"} with ${shots} shot${shots === 1 ? "" : "s"}, in the order they will be sent.`;
  $("shots").replaceChildren(...report.items.map(stepCard));
  $("send").disabled = sending || !steps;
}

// The side panel can change the report while this page is open.
onReport(async (next) => {
  const same = JSON.stringify(next?.items) === JSON.stringify(report?.items) && next?.sent === report?.sent;
  report = next;
  if (sending || same) return;
  await loadPictures();
  draw();
});

if (report) {
  await loadPictures();
  for (const input of $("kinds").querySelectorAll("input")) {
    input.checked = input.value === report.kind;
    input.onchange = () => save("set", { kind: input.value });
  }
  for (const k of ["title", "details"]) {
    $(k).value = report[k];
    $(k).onchange = () => save("set", { [k]: $(k).value.trim() });
  }
  if (report.sent) say("Part of this report was sent. Press Send to finish it.");
}
draw();

$("title").oninput = () => { if (!sending) say(""); };

$("send").onclick = async () => {
  if (sending) return;
  const { webhook, name } = await getSettings();
  if (!WEBHOOK.test(webhook)) { say("Add your Discord channel link in Settings first.", true); return chrome.runtime.openOptionsPage(); }
  if (!$("title").value.trim()) { say("Give it a title.", true); return $("title").focus(); }
  sending = $("send").disabled = $("discard").disabled = true;
  say("Sending…");
  try {
    await edit("set", { title: $("title").value.trim(), details: $("details").value.trim() });
    const now = await getReport();
    if (!now) throw new Error("This report was closed.");
    report = now;
    await loadPictures();
    // A shot whose picture is lost is left out, so the pictures still match their steps.
    now.items = now.items.filter((x) => x.type === "text" || pictures.has(x.id));
    await send(webhook, { ...now, browser: navigator.userAgent }, shotsOf(now).map((x) => ({ blob: pictures.get(x.id) })), name, (sent) => edit("sent", { sent }));
    await ask("discard");
    report = null;
    draw();
    $("head").textContent = "Sent";
    $("text").textContent = "Your report is in Discord. You can close this tab.";
    $("mark").setAttribute("d", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.5l2.7 2.7L16 9.5");
  } catch (e) {
    say(e.message, true);
    $("discard").disabled = false;
  }
  sending = false;
  draw();
};

$("discard").onclick = async () => {
  if (!$("discard").dataset.sure) { $("discard").dataset.sure = "1"; $("discard").classList.add("sure"); $("discard").textContent = "Delete everything?"; return; }
  await ask("discard");
  report = null;
  draw();
};
