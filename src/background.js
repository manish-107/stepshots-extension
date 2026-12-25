// Starts and ends a report, keeps the floating bar on the tabs it covers, and takes the pictures.
import { getReport, setReport, clearReport, getSettings, siteAllowed, cleanUrl, putPicture, deletePicture, shotsOf } from "./store.js";

// Changes to the report run one after another, so two tabs can't overwrite each other.
let queue = Promise.resolve();
function change(fn) {
  const next = queue.then(async () => {
    const report = await getReport();
    if (!report) return null;
    const result = await fn(report);
    await setReport(report);
    return result ?? report;
  });
  queue = next.catch(() => {});
  return next;
}

async function badge(report) {
  await chrome.action.setBadgeBackgroundColor({ color: "#e5484d" });
  await chrome.action.setBadgeText({ text: report ? String(shotsOf(report).length) : "" });
}

async function showBar(tabId, url) {
  if (!/^https?:/.test(url ?? "")) return "StepShots can't run on this page. Open a website first.";
  if (!siteAllowed(url, (await getSettings()).sites)) return "This site is not in your StepShots settings.";
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["src/content.js"] });
    return null;
  } catch {
    return "Chrome doesn't allow extensions on this page.";
  }
}

async function start(tab) {
  // The report comes first: a bar that finds no report removes itself.
  const isNew = !(await getReport());
  if (isNew) {
    await clearReport();
    await setReport({ id: crypto.randomUUID().slice(0, 8), kind: "Bug", title: "", details: "", started: new Date().toISOString(), tabs: [], sent: 0, clicks: [], items: [] });
  }
  const error = await showBar(tab.id, tab.url);
  if (error) {
    if (isNew) await clearReport();
    return { error };
  }
  await change((r) => { if (!r.tabs.includes(tab.id)) r.tabs.push(tab.id); });
  await badge(await getReport());
  return {};
}

async function end() {
  const report = await getReport();
  await clearReport();
  await badge(null);
  for (const id of report?.tabs ?? []) chrome.tabs.sendMessage(id, { type: "gone" }).catch(() => {});
}

const counts = (report) => ({ count: shotsOf(report).length, items: report?.items.length ?? 0 });

// Every page that shows the report, after it changed.
async function changed(report) {
  await badge(report);
  for (const t of report.tabs) chrome.tabs.sendMessage(t, { type: "count", ...counts(report) }).catch(() => {});
}

async function addShot(tab, m) {
  const id = crypto.randomUUID();
  await putPicture(id, await (await fetch(m.picture)).blob());
  const report = await change((r) => {
    if (r.sent) throw new Error("This report is half sent. Finish sending it first.");
    r.items.push({ id, type: "shot", note: m.note, url: cleanUrl(tab.url), title: tab.title ?? "", clicks: r.clicks ?? [], width: m.width, height: m.height });
    r.clicks = [];
  });
  if (!report) return { error: "This report was closed." };
  await changed(report);
  return counts(report);
}

const edits = {
  set(r, m) { for (const k of ["kind", "title", "details"]) if (typeof m[k] === "string") r[k] = m[k]; },
  note(r, m) { const x = r.items.find((i) => i.id === m.id); if (x) x.note = m.note; },
  sent(r, m) { r.sent = m.sent; },
  // The next three change the order, which must stay once a part is in Discord.
  add(r, m) { r.items.splice(m.at ?? r.items.length, 0, { id: crypto.randomUUID(), type: "text", note: m.note }); },
  move(r, m) {
    const from = r.items.findIndex((i) => i.id === m.id);
    if (from < 0) return;
    const [x] = r.items.splice(from, 1);
    r.items.splice(m.to, 0, x); // `to` is its place in the finished list
  },
  remove(r, m) { r.items = r.items.filter((i) => i.id !== m.id); },
};

async function edit(m) {
  const report = await change((r) => {
    if (r.sent && ["add", "move", "remove"].includes(m.op)) throw new Error("Part of this report is already in Discord, so its steps can't change.");
    edits[m.op](r, m);
  });
  if (!report) return { error: "This report was closed." };
  if (m.op === "remove") await deletePicture(m.id);
  await changed(report);
  return {};
}

// The report's tab the user is looking at.
async function currentTab() {
  const report = await getReport();
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return { report, tab: tabs[0] };
}

const handlers = {
  async start(m) { return start(await chrome.tabs.get(m.tabId)); },
  async state() { const r = await getReport(); return { active: Boolean(r), ...counts(r) }; },
  async capture(_m, tab) {
    if (!tab?.active) return { error: "Open this tab first." };
    return { picture: await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }) };
  },
  async shot(m, tab) { return addShot(tab, m); },
  async click(m) {
    await change((r) => { if (r.clicks?.at(-1) !== m.text) r.clicks = [...(r.clicks ?? []), m.text].slice(-15); });
    return {};
  },
  edit,
  // From the side panel: start, or take a shot, on the tab next to it.
  async startHere() {
    const { tab } = await currentTab();
    return tab ? start(tab) : { error: "Open a website first." };
  },
  async takeHere() {
    const { report, tab } = await currentTab();
    if (!tab) return { error: "Open a website first." };
    if (!report?.tabs.includes(tab.id)) { const r = await start(tab); if (r.error) return r; }
    try { await chrome.tabs.sendMessage(tab.id, { type: "take" }); return {}; } catch { return { error: "Reload this page and try again." }; }
  },
  // Opens the side panel, or closes it if it was open. Chrome opens it only straight after a click, so nothing may
  // be awaited before open(); on an open panel it does nothing.
  async panel(_m, { windowId }) {
    const before = chrome.runtime.sendMessage({ type: "panelOpen", windowId }).catch(() => false); // only an open panel answers
    const opening = chrome.sidePanel.open({ windowId });
    const wasOpen = await before;
    await opening;
    if (wasOpen) await chrome.runtime.sendMessage({ type: "closePanel", windowId }).catch(() => {});
    return {};
  },
  async finish() {
    const url = chrome.runtime.getURL("src/report.html");
    const [open] = await chrome.runtime.getContexts({ contextTypes: ["TAB"], documentUrls: [url] });
    if (open) {
      await chrome.tabs.update(open.tabId, { active: true });
      await chrome.tabs.reload(open.tabId);
    } else await chrome.tabs.create({ url });
    return {};
  },
  async discard() { await end(); return {}; },
};

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const run = handlers[m?.type];
  if (!run) return false;
  run(m, sender.tab).then(reply, (e) => reply({ error: String(e?.message ?? e) }));
  return true;
});

// The bar comes back after every page load, and follows links that open a new tab.
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== "complete") return;
  const report = await getReport();
  if (report?.tabs.includes(tabId)) await showBar(tabId, tab.url);
});
chrome.tabs.onCreated.addListener(async (tab) => {
  if (!tab.openerTabId) return;
  const report = await getReport();
  if (!report?.tabs.includes(tab.openerTabId)) return;
  if ((tab.pendingUrl ?? tab.url ?? "").startsWith("chrome")) return;
  await change((r) => { if (!r.tabs.includes(tab.id)) r.tabs.push(tab.id); });
});
chrome.tabs.onRemoved.addListener((tabId) => {
  change((r) => { r.tabs = r.tabs.filter((t) => t !== tabId); });
});
chrome.runtime.onStartup.addListener(async () => badge(await getReport()));
