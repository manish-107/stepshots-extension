// The report being made. Its text is in chrome.storage.local ("report"), its pictures in IndexedDB.
//   report: { id, kind, title, details, started, tabs: [tab id], sent: messages already sent,
//             clicks: [clicks since the last shot], items: the flow, in order }
//   item:   { id, type: "shot", note, url, title, clicks: [text], width, height } or { id, type: "text", note }
// Only background.js changes it, one change after another. Pages ask for a change with edit().

export async function getReport() {
  const { report } = await chrome.storage.local.get("report");
  // A report left open by version 0.2 or older had only shots.
  if (report && !report.items) report.items = (report.shots ?? []).map((x) => ({ ...x, type: "shot", clicks: x.steps ?? [] }));
  return report ?? null;
}
export const setReport = (report) => chrome.storage.local.set({ report });
export const shotsOf = (report) => report?.items.filter((x) => x.type === "shot") ?? [];
export const ask = (type, data = {}) => chrome.runtime.sendMessage({ type, ...data });

export async function edit(op, data = {}) {
  const r = await ask("edit", { op, ...data });
  if (r?.error) throw new Error(r.error);
}

// Calls back with the report, or null, whenever it changes.
export function onReport(fn) {
  chrome.storage.local.onChanged.addListener((c) => { if (c.report) fn(c.report.newValue ?? null); });
}

// A link saved in Settings wins; else the one in a local .env file next to manifest.json, if there is one.
export async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  const all = { webhook: "", name: "", sites: "", ...settings };
  all.webhook ||= await envWebhook();
  return all;
}

async function envWebhook() {
  try {
    const text = await (await fetch(chrome.runtime.getURL(".env"))).text();
    return /^\s*DISCORD_WEBHOOK\s*=\s*["']?([^\s"']+)/m.exec(text)?.[1] ?? "";
  } catch {
    return ""; // no .env file
  }
}
export const setSettings = (settings) => chrome.storage.local.set({ settings });

// Settings hold one site per line. Empty means every site. "example.com" also covers its subdomains.
export function siteAllowed(url, sites) {
  const list = sites.split(/[\s,]+/).filter(Boolean)
    .map((s) => s.toLowerCase().replace(/^\w+:\/\//, "").replace(/^\*\./, "").replace(/\/.*$/, ""));
  if (!list.length) return true;
  const { host, hostname } = new URL(url);
  return list.some((s) => host === s || hostname === s || hostname.endsWith(`.${s}`));
}

// Links can carry login tokens: hide the value of anything that looks like one.
const SECRET = /token|secret|passw|pwd|auth|session|signature|otp|jwt|api.?key|^(code|key|sig|sid)$/i;
export function cleanUrl(url) {
  try {
    const u = new URL(url);
    u.username = u.password = "";
    for (const k of [...u.searchParams.keys()]) if (SECRET.test(k)) u.searchParams.set(k, "hidden");
    if (u.hash.includes("=")) u.hash = "";
    return u.href;
  } catch {
    return "";
  }
}

function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("stepshots", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pictures");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function pictures(mode, run) {
  const d = await db();
  try {
    return await new Promise((resolve, reject) => {
      const tx = d.transaction("pictures", mode);
      const r = run(tx.objectStore("pictures"));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    d.close();
  }
}

export const putPicture = (id, blob) => pictures("readwrite", (s) => s.put(blob, id));
export const getPicture = (id) => pictures("readonly", (s) => s.get(id));
export const deletePicture = (id) => pictures("readwrite", (s) => s.delete(id));

export async function clearReport() {
  await chrome.storage.local.remove("report");
  await pictures("readwrite", (s) => s.clear());
}
