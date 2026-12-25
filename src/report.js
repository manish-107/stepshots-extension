import { getReport, setReport, getSettings, getPicture, deletePicture } from "./store.js";
import { icon } from "./icons.js";
import { WEBHOOK, send } from "./discord.js";

const $ = (id) => document.getElementById(id);
const say = (text, bad = false) => { $("status").textContent = text; $("status").className = bad ? "error" : "muted"; };
const ask = (type) => chrome.runtime.sendMessage({ type });

let report = await getReport();
const pictures = new Map();
let sending = false;

// Read again before saving: a shot may have been added in another tab meanwhile.
async function save(change) {
  const now = await getReport();
  if (!now || now.id !== report.id) throw new Error("This report was closed.");
  change(now);
  await setReport(now);
  report = now;
}

function shotCard(shot, i) {
  const card = document.createElement("section");
  card.className = "shot";
  const img = document.createElement("img");
  img.alt = `Shot ${i + 1}`;
  img.src = URL.createObjectURL(pictures.get(shot.id));
  img.onload = () => URL.revokeObjectURL(img.src);
  const note = document.createElement("input");
  note.value = shot.note;
  note.maxLength = 300;
  note.placeholder = "Add a note";
  note.setAttribute("aria-label", `Note for shot ${i + 1}`);
  note.onchange = () => save((r) => { r.shots.find((s) => s.id === shot.id).note = note.value.trim(); });
  const button = (name, label, run, off) => {
    const b = document.createElement("button");
    b.className = "quiet square";
    b.append(icon(name));
    b.title = label;
    b.setAttribute("aria-label", `${label}, shot ${i + 1}`);
    b.disabled = off;
    b.onclick = async () => { await save(run); draw(); ask("recount"); };
    return b;
  };
  const move = (by) => (r) => { const k = r.shots.findIndex((s) => s.id === shot.id); const [x] = r.shots.splice(k, 1); r.shots.splice(k + by, 0, x); };
  const div = (name, ...children) => { const d = document.createElement("div"); d.className = name; d.append(...children); return d; };
  const locked = report.sent > 0; // part of it is in Discord already: the order must stay
  const tools = report.shots.length > 1 ? [button("up", "Move up", move(-1), locked || i === 0), button("down", "Move down", move(1), locked || i === report.shots.length - 1)] : [];
  const row = div("row", div("no", String(i + 1)), div("grow", note), ...tools,
    button("trash", "Delete", (r) => { r.shots = r.shots.filter((s) => s.id !== shot.id); deletePicture(shot.id); }, locked));
  const info = div("info muted small", [shot.url, ...shot.steps].filter(Boolean).join(" · "));
  card.append(div("view", img), div("body", row, info));
  return card;
}

function draw() {
  $("page").hidden = $("bar").hidden = !report;
  $("empty").hidden = Boolean(report);
  if (!report) return;
  $("sub").textContent = `${report.shots.length} shot${report.shots.length === 1 ? "" : "s"}, in the order they will be sent.`;
  $("shots").replaceChildren(...report.shots.map(shotCard));
  $("send").disabled = !report.shots.length;
}

if (report) {
  for (const s of report.shots) {
    const blob = await getPicture(s.id);
    if (blob) pictures.set(s.id, blob);
  }
  report.shots = report.shots.filter((s) => pictures.has(s.id));
  for (const input of $("kinds").querySelectorAll("input")) {
    input.checked = input.value === report.kind;
    input.onchange = () => save((r) => { r.kind = input.value; });
  }
  for (const k of ["title", "details"]) {
    $(k).value = report[k];
    $(k).onchange = () => save((r) => { r[k] = $(k).value.trim(); });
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
    await save((r) => { for (const k of ["title", "details"]) r[k] = $(k).value.trim(); });
    const shots = report.shots.filter((s) => pictures.has(s.id));
    if (shots.length !== report.shots.length) throw new Error("A new shot was added. Reload this page to include it.");
    await send(webhook, { ...report, browser: navigator.userAgent }, shots.map((s) => ({ blob: pictures.get(s.id) })), name, (sent) => save((r) => { r.sent = sent; }));
    await ask("discard");
    report = null;
    draw();
    $("head").textContent = "Sent";
    $("text").textContent = "Your report is in Discord. You can close this tab.";
    $("mark").setAttribute("d", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.5l2.7 2.7L16 9.5");
  } catch (e) {
    say(e.message, true);
    $("send").disabled = $("discard").disabled = false;
  }
  sending = false;
};

$("discard").onclick = async () => {
  if (!$("discard").dataset.sure) { $("discard").dataset.sure = "1"; $("discard").classList.add("sure"); $("discard").textContent = "Delete everything?"; return; }
  await ask("discard");
  report = null;
  draw();
};
