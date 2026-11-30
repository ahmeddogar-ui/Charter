// Records the trailer's clips from the real app: each clip is the browser's
// screencast (JPEG frames at 2x, each with its time) plus the cursor's moves,
// written to public/clips/<clip>/ with an index in public/clips/clips.json.
// Static pages are saved as stills. Run on a fresh database, since it files
// the requests it shows:
//
//   demo/trailer/prepare-db.sh
//   DATABASE_URL=postgresql://localhost:5432/club_setup_tool_trailer uv run uvicorn app.main:app --port 8010
//   BASE_URL=http://localhost:8010 node demo/trailer/capture.mjs
import { createRequire } from "node:module";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Playwright is installed with the frontend's dev dependencies.
const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const BASE_URL = process.env.BASE_URL || "http://localhost:8000";
const OUTPUT_DIR = fileURLToPath(new URL("./public/clips/", import.meta.url));
const PASSWORD = "demo-password";
const VIEWPORT = { width: 1440, height: 900 };
const SCALE = 2;
const CURSOR_MOVE_MS = 550;
const TYPING_DELAY_MS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
// seed-demo books DV 2074 three times five days ahead (app/seed.py).
const BUSY_ROOM = "DV 2074";
const BUSY_DAY = new Date(Date.now() + 5 * DAY_MS).toLocaleDateString("en-CA");
const NEW_CLUB = "Sailing Club";
const FUNDING_TITLE = "Competition travel";

const clips = {};
const stills = {};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => Date.now() / 1000;

async function signIn(browser, email) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/signin`);
  await page.getByLabel(/^email/i).fill(email);
  await page.getByLabel(/^password/i).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"));
  await page.waitForLoadState("networkidle");
  return page;
}

// A fresh load, so no toast from an off-camera step is still showing.
async function settle(page) {
  await page.reload();
  await page.waitForLoadState("networkidle");
}

/** Records `actions` on `page` as clip `name`. The actions get helpers that
 * move the logged cursor at a person's pace before each click or keystroke. */
async function record(page, name, actions) {
  const dir = `${OUTPUT_DIR}${name}/`;
  await mkdir(dir, { recursive: true });
  const frames = [];
  const cursor = [];
  const writes = [];
  let position = { x: VIEWPORT.width * 0.62, y: VIEWPORT.height * 0.72 };
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = `${String(frames.length).padStart(4, "0")}.jpg`;
    frames.push({ file, t: metadata.timestamp });
    writes.push(writeFile(`${dir}${file}`, Buffer.from(data, "base64")));
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });

  async function moveTo(locator) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    const target = { x: box.x + Math.min(box.width / 2, 60), y: box.y + box.height / 2 };
    const start = now();
    cursor.push({ t: start, ...position });
    await sleep(CURSOR_MOVE_MS);
    cursor.push({ t: start + CURSOR_MOVE_MS / 1000, ...target });
    position = target;
    await page.mouse.move(target.x, target.y);
  }
  const helpers = {
    pause: (ms) => sleep(ms),
    async click(locator) {
      await moveTo(locator);
      await sleep(120);
      await page.mouse.down();
      await page.mouse.up();
    },
    async type(locator, text) {
      await helpers.click(locator);
      await locator.pressSequentially(text, { delay: TYPING_DELAY_MS });
    },
    async fill(locator, value) {
      await helpers.click(locator);
      await locator.fill(value);
    },
    async select(locator, label) {
      await moveTo(locator);
      await locator.selectOption({ label });
    },
  };

  await page.mouse.move(position.x, position.y);
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 92,
    maxWidth: VIEWPORT.width * SCALE,
    maxHeight: VIEWPORT.height * SCALE,
  });
  await sleep(400);
  const start = now();
  cursor.push({ t: start, ...position });
  await actions(helpers);
  await page.waitForLoadState("networkidle");
  await sleep(900);
  const end = now();
  await cdp.send("Page.stopScreencast");
  await Promise.all(writes);
  await cdp.detach();
  clips[name] = { viewport: VIEWPORT, start, end, frames, cursor };
  console.log(`clip ${name}: ${(end - start).toFixed(1)} s, ${frames.length} frames`);
}

async function still(page, name) {
  await page.waitForLoadState("networkidle");
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `${OUTPUT_DIR}${name}.png` });
  stills[name] = { viewport: VIEWPORT };
  console.log(`still ${name}`);
}

function requirementRow(page, label) {
  return page.getByRole("row").filter({ has: page.getByText(label, { exact: true }) });
}

async function confirmDialog(page, buttonName) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: buttonName }).click();
  await dialog.waitFor({ state: "detached" });
}

async function openNewRequest(page, clubName) {
  await page.goto(BASE_URL);
  await page.getByRole("link", { name: clubName }).first().click();
  await page.getByRole("tab", { name: "Requests" }).click();
  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("heading", { name: "New request" }).waitFor();
  await page.waitForLoadState("networkidle");
}

await rm(OUTPUT_DIR, { recursive: true, force: true });
await mkdir(OUTPUT_DIR, { recursive: true });
const browser = await chromium.launch();
try {
  const lead = await signIn(browser, "demo-lead@example.com");
  const admin = await signIn(browser, "demo-admin@example.com");
  const finance = await signIn(browser, "demo-finance@example.com");

  // Register a club.
  await lead.goto(BASE_URL);
  await lead.waitForLoadState("networkidle");
  await record(lead, "register", async ({ click, type, pause }) => {
    await click(lead.getByRole("button", { name: "New club" }).or(lead.getByRole("link", { name: "New club" })).first());
    await lead.getByPlaceholder("e.g. Chess Club").waitFor();
    await pause(300);
    await type(lead.getByPlaceholder("e.g. Chess Club"), NEW_CLUB);
    await type(lead.getByPlaceholder("What does your club do?"), "Sailing lessons and regattas on the lake.");
    await click(lead.getByRole("button", { name: "Create club" }));
    await lead.getByRole("heading", { name: NEW_CLUB }).first().waitFor();
  });
  const clubUrl = lead.url();
  for (const label of ["Constitution", "Executive list", "Budget", "Advisor form"]) {
    await requirementRow(lead, label).getByRole("button", { name: "Provide link" }).click();
    await lead.getByRole("dialog").getByPlaceholder("https://").fill(`https://drive.example.com/sailing-club/${label.toLowerCase().replace(" ", "-")}.pdf`);
    await confirmDialog(lead, "Save link");
  }
  await lead.getByRole("button", { name: "Submit for review" }).click();
  await lead.getByText("Submitted", { exact: true }).first().waitFor();

  // Review and approve the club: all but the last requirement approved off camera.
  await admin.goto(clubUrl);
  await admin.getByRole("button", { name: "Start review" }).click();
  for (const label of ["Constitution", "Executive list", "Budget", "Advisor form", "Bank account setup"]) {
    await requirementRow(admin, label).getByRole("button", { name: "Approve" }).click();
    await confirmDialog(admin, "Approve");
  }
  await settle(admin);
  await record(admin, "review", async ({ click, type }) => {
    await click(requirementRow(admin, "Executive onboarding").getByRole("button", { name: "Approve" }));
    const dialog = admin.getByRole("dialog");
    await type(dialog.getByRole("textbox"), "Onboarding done.");
    await click(dialog.getByRole("button", { name: "Approve" }));
    await dialog.waitFor({ state: "detached" });
    await click(admin.getByRole("button", { name: "Approve club" }));
    await admin.getByRole("button", { name: "Approve club" }).waitFor({ state: "detached" });
  });

  // Discuss with admins: the admin's welcome is posted off camera.
  await admin.getByPlaceholder("Write a comment").fill("Approved, welcome! Ask here if you need anything for your first event.");
  await admin.getByRole("button", { name: "Post comment" }).click();
  await admin.getByText("Approved, welcome!").waitFor();
  await lead.goto(clubUrl);
  await lead.getByText("Approved, welcome!").waitFor();
  await lead.getByRole("button", { name: "Post comment" }).scrollIntoViewIfNeeded();
  await lead.evaluate(() => window.scrollBy(0, 200));
  await sleep(300);
  await record(lead, "discuss", async ({ click, type }) => {
    await type(lead.getByPlaceholder("Write a comment"), "Thanks! We'll book a room for our first meeting.");
    await click(lead.getByRole("button", { name: "Post comment" }));
    await lead.getByText("for our first meeting").first().waitFor();
  });

  // Book a room.
  await openNewRequest(lead, "Robotics Club");
  const room = lead.getByRole("combobox", { name: /^room/i });
  await record(lead, "book", async ({ click, type, select, fill }) => {
    await click(lead.getByRole("group", { name: "Type" }).getByText("Room booking", { exact: true }));
    await type(lead.getByLabel(/^title/i), "Robot build night");
    const label = (await room.locator("option", { hasText: BUSY_ROOM }).textContent()).trim();
    await select(room, label);
    await fill(lead.getByLabel(/^date/i), BUSY_DAY);
    await lead.getByText(/^Already booked that day/).waitFor();
    await fill(lead.getByLabel(/^start time/i), "12:00");
    await fill(lead.getByLabel(/^end time/i), "14:00");
  });

  // Request funding.
  await openNewRequest(lead, "Robotics Club");
  await lead.getByLabel(/^title/i).fill(FUNDING_TITLE);
  await record(lead, "funding", async ({ click, type }) => {
    await type(lead.getByLabel("Description").nth(0), "Bus to Waterloo");
    await type(lead.getByLabel(/^amount/i).nth(0), "450");
    await click(lead.getByRole("button", { name: "Add line item" }));
    await type(lead.getByLabel("Description").nth(1), "Competition entry");
    await type(lead.getByLabel(/^amount/i).nth(1), "200");
  });
  await lead.getByRole("button", { name: "Save draft" }).click();
  await lead.getByRole("heading", { name: FUNDING_TITLE }).waitFor();
  await lead.getByRole("button", { name: "Submit for review" }).click();
  await lead.getByText("Submitted", { exact: true }).first().waitFor();

  // Two-step approval: the admin, then finance.
  await admin.goto(`${BASE_URL}/review`);
  await admin.getByRole("link", { name: FUNDING_TITLE }).click();
  await admin.getByRole("button", { name: "Start review" }).click();
  await admin.getByText("In review", { exact: true }).first().waitFor();
  await settle(admin);
  await record(admin, "admin-approve", async ({ click }) => {
    await click(admin.getByRole("button", { name: "Approve", exact: true }));
    await click(admin.getByRole("dialog").getByRole("button", { name: "Approve" }));
    await admin.getByText("Approved by Demo Admin").waitFor();
  });
  await finance.goto(`${BASE_URL}/review`);
  await finance.getByRole("link", { name: FUNDING_TITLE }).click();
  await finance.getByRole("heading", { name: FUNDING_TITLE }).waitFor();
  await finance.waitForLoadState("networkidle");
  await record(finance, "finance-approve", async ({ click }) => {
    await click(finance.getByRole("button", { name: "Approve", exact: true }));
    await click(finance.getByRole("dialog").getByRole("button", { name: "Approve" }));
    await finance.getByText("Approved by Demo Finance").waitFor();
  });

  // Oversight.
  await admin.goto(BASE_URL);
  await admin.waitForLoadState("networkidle");
  await record(admin, "clubs", async ({ click, pause }) => {
    await pause(600);
    await click(admin.getByRole("button", { name: "Approved", exact: true }).first());
    await pause(500);
  });
  await admin.goto(`${BASE_URL}/activity`);
  await admin.waitForLoadState("networkidle");
  await record(admin, "activity", async ({ click }) => {
    await click(admin.getByRole("button", { name: "Robotics Club" }).first());
    await admin.getByText("Club: Robotics Club").waitFor();
  });

  // The closing screens.
  await admin.goto(`${BASE_URL}/users`);
  await still(admin, "users");
  await admin.goto(BASE_URL);
  const download = admin.waitForEvent("download");
  await admin.getByRole("button", { name: "Export CSV" }).click();
  await download;
  await admin.getByText("Export downloaded").waitFor();
  await still(admin, "export");
  await settle(admin);
  await admin.getByRole("button", { name: "Toggle theme" }).click();
  await sleep(400);
  await still(admin, "dark-mode");
} finally {
  await browser.close();
}
await writeFile(`${OUTPUT_DIR}clips.json`, `${JSON.stringify({ clips, stills }, null, 2)}\n`);
console.log(`Saved ${Object.keys(clips).length} clips and ${Object.keys(stills).length} stills to demo/trailer/public/clips/`);
