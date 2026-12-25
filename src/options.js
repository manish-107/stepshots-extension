import { getSettings, setSettings } from "./store.js";
import { WEBHOOK, lookup } from "./discord.js";

const $ = (id) => document.getElementById(id);
const say = (text, bad = false) => { $("status").textContent = text; $("status").className = bad ? "error" : "muted"; };

const s = await getSettings();
for (const k of ["webhook", "name", "sites"]) $(k).value = s[k];

$("form").onsubmit = async (e) => {
  e.preventDefault();
  const next = { webhook: $("webhook").value.trim(), name: $("name").value.trim(), sites: $("sites").value.trim() };
  if (next.webhook && !WEBHOOK.test(next.webhook)) return say("That is not a Discord webhook link.", true);
  await setSettings(next);
  if (!next.webhook) return say("Saved. Add a channel link to send reports.");
  say("Checking the link…");
  try { say(`Saved. Connected to "${await lookup(next.webhook)}".`); } catch (err) { say(`Saved, but: ${err.message}`, true); }
};
