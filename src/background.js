// Starts and ends a report, keeps the floating bar on the tabs it covers, and takes the pictures.
import { getReport, setReport, clearReport, getSettings, siteAllowed, cleanUrl, putPicture } from "./store.js";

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
  await chrome.action.setBadgeText({ text: report ? String(report.shots.length) : "" });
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
    await setReport({ id: crypto.randomUUID().slice(0, 8), kind: "Bug", title: "", details: "", started: new Date().toISOString(), tabs: [], sent: 0, steps: [], shots: [] });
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

async function addShot(tab, m) {
  const id = crypto.randomUUID();
  await putPicture(id, await (await fetch(m.picture)).blob());
  const shot = { id, note: m.note, url: cleanUrl(tab.url), title: tab.title ?? "", steps: [], width: m.width, height: m.height };
  const report = await change((r) => { shot.steps = r.steps ?? []; r.steps = []; r.shots.push(shot); });
  if (!report) return { error: "This report was closed." };
  await badge(report);
  for (const t of report.tabs) if (t !== tab.id) chrome.tabs.sendMessage(t, { type: "count", count: report.shots.length }).catch(() => {});
  return { count: report.shots.length };
}

const handlers = {
  async start(m) { return start(await chrome.tabs.get(m.tabId)); },
  async state() { const r = await getReport(); return { active: Boolean(r), count: r?.shots.length ?? 0 }; },
  async capture(_m, tab) {
    if (!tab?.active) return { error: "Open this tab first." };
    return { picture: await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }) };
  },
  async shot(m, tab) { return addShot(tab, m); },
  async step(m) {
    await change((r) => { if (r.steps?.at(-1) !== m.step) r.steps = [...(r.steps ?? []), m.step].slice(-15); });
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
  async recount() { await badge(await getReport()); return {}; },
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
