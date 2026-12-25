import { icon } from "./icons.js";
import { ask } from "./store.js";

const $ = (id) => document.getElementById(id);

const s = await ask("state");
$("settings").append(icon("gear"));
$("text").textContent = s.active ? `${s.count} shot${s.count === 1 ? "" : "s"} in your open report.` : "Take screenshots as you go, mark them up, and send them together.";
$("go").textContent = s.active ? "Continue on this tab" : "Start";
$("finish").hidden = !s.active || !s.items;
$("discard").hidden = !s.active;

function result(r) {
  if (!r?.error) return window.close();
  $("error").textContent = r.error;
  $("error").hidden = false;
}
$("go").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const r = await ask("start", { tabId: tab.id });
  if (!r?.error) await chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {}); // the bar works without it
  result(r);
};
$("finish").onclick = async () => result(await ask("finish"));
$("discard").onclick = async () => {
  if ($("discard").dataset.sure) return result(await ask("discard"));
  $("discard").dataset.sure = "1";
  $("discard").classList.add("sure");
  $("discard").textContent = "Delete this report?";
};
$("settings").onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
