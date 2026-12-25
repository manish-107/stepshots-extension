import { icon } from "./icons.js";

const $ = (id) => document.getElementById(id);
const ask = (type, data = {}) => chrome.runtime.sendMessage({ type, ...data });

const s = await ask("state");
$("settings").append(icon("gear"));
$("text").textContent = s.active ? `${s.count} shot${s.count === 1 ? "" : "s"} in your open report.` : "Take screenshots as you go, mark them up, and send them together.";
$("go").textContent = s.active ? "Continue on this tab" : "Start";
$("finish").hidden = !s.active || !s.count;
$("discard").hidden = !s.active;

function result(r) {
  if (!r?.error) return window.close();
  $("error").textContent = r.error;
  $("error").hidden = false;
}
$("go").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  result(await ask("start", { tabId: tab.id }));
};
$("finish").onclick = async () => result(await ask("finish"));
$("discard").onclick = async () => {
  if ($("discard").dataset.sure) return result(await ask("discard"));
  $("discard").dataset.sure = "1";
  $("discard").classList.add("sure");
  $("discard").textContent = `Delete ${s.count} shot${s.count === 1 ? "" : "s"}?`;
};
$("settings").onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
