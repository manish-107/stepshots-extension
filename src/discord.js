// Sends a report to a Discord channel through its webhook: one message, or several when there are many shots.
// The first message also carries report.json with the full text, for tools that read the channel.

export const WEBHOOK = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;
const FILES = 9; // Discord takes 10 per message; the first one also has report.json
const BYTES = 9e6;

export function batches(pictures) {
  const out = [[]];
  let size = 0;
  for (const p of pictures) {
    if (out.at(-1).length && (out.at(-1).length === FILES || size + p.blob.size > BYTES)) { out.push([]); size = 0; }
    out.at(-1).push(p);
    size += p.blob.size;
  }
  return out;
}

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function message(report, name, part, parts) {
  const tag = `-# StepShots ${report.id}${parts > 1 ? ` · ${part + 1} of ${parts}` : ""}${name ? ` · from ${name}` : ""}`;
  const head = `**${report.kind}: ${report.title}**`;
  if (part) return `${head}\n${tag}`;
  const lines = [head];
  if (report.details) lines.push(cut(report.details, 700));
  let left = 1900 - lines.join("\n").length - tag.length;
  const shots = [];
  let page = null;
  for (const [i, s] of report.shots.entries()) {
    const line = `${i + 1}. ${s.note || s.title || "Screenshot"}${s.url && s.url !== page ? ` <${s.url}>` : ""}`;
    page = s.url;
    if (left - line.length < 30) { shots.push("…more in report.json"); break; }
    left -= line.length + 1;
    shots.push(line);
  }
  return [...lines, "", ...shots, "", tag].join("\n");
}

async function post(webhook, form) {
  for (let i = 0; ; i++) {
    const r = await fetch(`${webhook}?wait=true`, { method: "POST", body: form });
    if (r.ok) return;
    const d = await r.json().catch(() => ({}));
    if (r.status === 429 && i < 4) { await new Promise((ok) => setTimeout(ok, Math.min(30, d.retry_after ?? 2) * 1000 + 250)); continue; }
    if (r.status === 401 || r.status === 404) throw new Error("Discord doesn't know this channel link any more. Paste a new one in Settings.");
    if (r.status === 413) throw new Error("A screenshot is too big for this Discord server.");
    throw new Error(`Discord said: ${d.message ?? r.status}`);
  }
}

// pictures: [{ blob }] in the order of report.shots. onSent is called after each message, so that trying again
// after a failure goes on from there.
export async function send(webhook, report, pictures, name, onSent) {
  const numbered = pictures.map((p, i) => ({ ...p, file: `shot-${String(i + 1).padStart(2, "0")}.${p.blob.type === "image/png" ? "png" : "jpg"}` }));
  const parts = batches(numbered);
  for (let part = report.sent ?? 0; part < parts.length; part++) {
    const form = new FormData();
    form.append("payload_json", JSON.stringify({ username: "StepShots", content: message(report, name, part, parts.length), allowed_mentions: { parse: [] } }));
    parts[part].forEach((p, i) => form.append(`files[${i}]`, p.blob, p.file));
    if (part === 0) {
      const { id, kind, title, details, started, browser } = report;
      const shots = report.shots.map((s, i) => ({ file: numbered[i].file, note: s.note, url: s.url, title: s.title, steps: s.steps, size: `${s.width}x${s.height}` }));
      form.append(`files[${parts[0].length}]`, new Blob([JSON.stringify({ id, kind, title, details, from: name, started, browser, messages: parts.length, shots }, null, 2)], { type: "application/json" }), "report.json");
    }
    await post(webhook, form);
    await onSent(part + 1);
  }
}

// The channel link's name, without posting anything.
export async function lookup(webhook) {
  const r = await fetch(webhook);
  if (!r.ok) throw new Error("Discord doesn't know this link. Copy it again from the channel's settings.");
  return (await r.json()).name;
}
