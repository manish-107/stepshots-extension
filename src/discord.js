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
const plain = (text) => text.replace(/([\\*_`~|[\]])/g, "\\$1"); // typed text must not turn into formatting

// Kept short: title, details, the notes, one page link. The rest (every link, the clicks, the browser) is in report.json.
export function message(report, name, part, parts) {
  const title = `**${report.kind}: ${cut(plain(report.title), 200)}**`;
  if (part) return `${title} (${part + 1} of ${parts})`;
  const lines = [title];
  if (report.details) lines.push(cut(plain(report.details), 300));
  const notes = report.shots.flatMap((s, i) => (s.note ? [`${i + 1}. ${cut(plain(s.note), 120)}`] : []));
  if (notes.length) lines.push("", ...notes.slice(0, 8), ...(notes.length > 8 ? [`…and ${notes.length - 8} more notes`] : []));
  const url = report.shots.find((s) => s.url)?.url;
  const end = [url && url.length < 300 ? `<${url}>` : "", name ? `from ${plain(name)}` : ""].filter(Boolean).join(" · ");
  if (end) lines.push("", end);
  return lines.join("\n");
}

async function post(webhook, form) {
  for (let i = 0; ; i++) {
    const r = await fetch(`${webhook}?wait=true`, { method: "POST", body: form });
    if (r.ok) return;
    const d = await r.json().catch(() => ({}));
    if (r.status === 429 && i < 4) { await new Promise((ok) => setTimeout(ok, Math.min(30, d.retry_after ?? 2) * 1000 + 250)); continue; }
    if (r.status === 401 || r.status === 404) throw new Error("Discord doesn't know this channel link any more. Paste a new one in Settings.");
    if (r.status === 413) throw new Error("This report is too big for Discord. Send fewer shots.");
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
