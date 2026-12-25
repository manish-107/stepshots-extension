const $ = (id) => document.getElementById(id);
const ask = (type, data = {}) => chrome.runtime.sendMessage({ type, ...data });

const s = await ask("state");
$("text").textContent = s.active ? `Report open with ${s.count} shot${s.count === 1 ? "" : "s"}.` : "Take marked screenshots as you go, then send them together.";
$("go").textContent = s.active ? "Show the bar on this tab" : "Start";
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
  $("discard").textContent = `Delete ${s.count} shot${s.count === 1 ? "" : "s"}?`;
};
$("settings").onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
