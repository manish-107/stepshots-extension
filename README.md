# StepShots

Chrome extension to capture any web page step by step, mark up the screenshots, and send them to your team on Discord.

Use it for bugs, design feedback, feature ideas or how-to steps.

## Install

1. Download this repo (Code, Download ZIP) and unzip it, or clone it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick this folder.
4. Pin StepShots in the toolbar.

## Set up

Open **Settings** from the StepShots button and paste a Discord webhook link (channel settings, Integrations, Webhooks).
Anyone with that link can post in the channel, so keep it private. You can also limit StepShots to the sites you test.

Or copy `.env.example` to `.env` and put the link there: StepShots uses it when Settings has none. Git ignores `.env`.
Never publish a copy of this folder that has it.

## Use

1. Click StepShots, then **Start**. A small bar appears on the page and stays there as you move between pages.
2. Click **Take shot** when something matters. Draw a box, arrow or line, add text, or hide private details. Click a mark to move or resize it. Click **Done**.
3. The side panel shows every step. Write text steps between the shots, drag to reorder, or delete. **Steps** on the bar opens and closes it.
4. Take as many shots as you need, then click **Finish**.
5. Check the order and notes, give it a title, and press **Send to Discord**.

## What it sends

- Your screenshots, notes, title and details
- The page link and title of each shot. Values that look like tokens or passwords are hidden from links.
- The names of buttons, links and fields you clicked between shots. Never what you typed.
- Your browser version, and your name if you set one

Everything stays in your browser until you press Send. The first Discord message also has a `report.json` with the full
report, for tools that read the channel. More than 9 screenshots are sent as several messages.

## Develop

Plain JavaScript, no build step. Reload the extension in `chrome://extensions` after a change.

```
node --test
```
