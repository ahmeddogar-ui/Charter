// Captures the trailer's screens from the real app: each shot is a still at
// 2x resolution plus where its action is (the focus box and the click
// target), written to public/shots/ with an index in public/shots/shots.json.
// Run on a fresh database, since it files the requests it shows:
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
const OUTPUT_DIR = fileURLToPath(new URL("./public/shots/", import.meta.url));
const PASSWORD = "demo-password";
const VIEWPORT = { width: 1440, height: 900 };
const PHONE_VIEWPORT = { width: 390, height: 844 };
const DAY_MS = 24 * 60 * 60 * 1000;
// seed-demo books DV 2074 three times five days ahead (app/seed.py).
const BUSY_ROOM = "DV 2074";
const BUSY_DAY = new Date(Date.now() + 5 * DAY_MS).toLocaleDateString("en-CA");
const NEW_CLUB = "Sailing Club";
const FUNDING_TITLE = "Regional competition travel";

const people = {
  lead: { email: "demo-lead@example.com" },
  admin: { email: "demo-admin@example.com" },
  finance: { email: "demo-finance@example.com" },
};

const shots = [];

async function box(locator) {
  await locator.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await locator.boundingBox();
  return { x, y, width, height };
}

/** Saves the screen as it is now. `focus` is what the shot zooms onto,
 * `click` what is clicked when the shot cuts (the next shot shows the result),
 * `callout` a short label that pops out near the focus. */
async function shot(page, name, { focus, click, callout } = {}) {
  await page.waitForLoadState("networkidle");
  const focusBox = focus ? await box(focus) : null;
  const clickBox = click ? await box(click) : null;
  await page.mouse.move(0, 0); // no hover styles in the still
  await page.screenshot({ path: `${OUTPUT_DIR}${name}.png` });
  const viewport = page.viewportSize();
  shots.push({ name, viewport, focus: focusBox, click: clickBox, callout: callout ?? null });
  console.log(`shot ${name}`);
}

async function signIn(browser, person, viewport = VIEWPORT) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/signin`);
  await page.getByLabel(/^email/i).fill(person.email);
  await page.getByLabel(/^password/i).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"));
  await page.waitForLoadState("networkidle");
  // Every navigation drops the injected style, so add it on each load.
  page.on("load", () => hideToasts(page).catch(() => {}));
  await hideToasts(page);
  return page;
}

// Toasts would cover other shots: hidden, except where a shot is about one.
const HIDE_TOASTS = "[data-sonner-toaster] { display: none !important; }";

async function hideToasts(page) {
  await page.addStyleTag({ content: HIDE_TOASTS });
}

function requirementRow(page, label) {
  return page.getByRole("row").filter({ has: page.getByText(label, { exact: true }) });
}

async function confirmDialog(page, buttonName) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: buttonName }).click();
  await dialog.waitFor({ state: "detached" });
}

async function registerClub(lead) {
  await lead.goto(BASE_URL);
  const newClub = lead.getByRole("link", { name: "New club" }).or(lead.getByRole("button", { name: "New club" })).first();
  await shot(lead, "my-clubs", { focus: lead.getByRole("table"), click: newClub });
  await newClub.click();

  await lead.getByPlaceholder("e.g. Chess Club").fill(NEW_CLUB);
  await lead.getByPlaceholder("What does your club do?").fill("Weekend sailing lessons, a racing team and regattas on the lake.");
  const create = lead.getByRole("button", { name: "Create club" });
  await shot(lead, "new-club-form", { focus: lead.locator("form"), click: create, callout: "Draft" });
  await create.click();
  await lead.getByRole("heading", { name: NEW_CLUB }).first().waitFor();

  const documents = ["Constitution", "Executive list", "Budget", "Advisor form"];
  for (const [index, label] of documents.entries()) {
    await requirementRow(lead, label).getByRole("button", { name: "Provide link" }).click();
    const dialog = lead.getByRole("dialog");
    await dialog.getByPlaceholder("https://").fill(`https://drive.example.com/sailing-club/${label.toLowerCase().replace(" ", "-")}.pdf`);
    if (index === 0) {
      await shot(lead, "link-document", { focus: dialog, click: dialog.getByRole("button", { name: "Save link" }) });
    }
    await confirmDialog(lead, "Save link");
  }
  const submit = lead.getByRole("button", { name: "Submit for review" });
  await shot(lead, "documents-linked", { focus: lead.getByRole("table").first(), click: submit, callout: "4 of 4 documents" });
  await submit.click();
  await lead.getByText("Submitted", { exact: true }).first().waitFor();
  return lead.url();
}

async function reviewClub(admin, clubUrl) {
  await admin.goto(clubUrl);
  await admin.getByRole("button", { name: "Start review" }).click();
  const constitution = requirementRow(admin, "Constitution");
  await shot(admin, "review-requirements", {
    focus: admin.getByRole("table").first(),
    click: constitution.getByRole("button", { name: "Approve" }),
    callout: "Under review",
  });
  await constitution.getByRole("button", { name: "Approve" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Constitution is complete and signed by the advisor.");
  await shot(admin, "approve-with-note", { focus: dialog, click: dialog.getByRole("button", { name: "Approve" }) });
  await confirmDialog(admin, "Approve");
  for (const label of ["Executive list", "Budget", "Advisor form", "Bank account setup", "Executive onboarding"]) {
    await requirementRow(admin, label).getByRole("button", { name: "Approve" }).click();
    await confirmDialog(admin, "Approve");
  }
  const approveClub = admin.getByRole("button", { name: "Approve club" });
  await shot(admin, "requirements-approved", { focus: admin.getByRole("table").first(), click: approveClub, callout: "6 of 6 approved" });
  await approveClub.click();
  await admin.getByText("Approved", { exact: true }).first().waitFor();
  await shot(admin, "club-approved", { focus: admin.getByText("Approved", { exact: true }).first(), callout: "Approved" });
}

async function discuss(lead, admin, clubUrl) {
  await lead.goto(clubUrl);
  const comments = lead.getByRole("region", { name: "Comments" }).or(lead.getByLabel("Comments")).first();
  await lead.getByPlaceholder("Write a comment").fill("Thanks! Can we book a room for our first meeting next week?");
  const post = lead.getByRole("button", { name: "Post comment" });
  await shot(lead, "lead-comment", { focus: post.locator("xpath=ancestor::div[contains(@class,'rounded')][1]"), click: post });
  await post.click();
  await comments.getByText("Can we book a room").waitFor();

  await admin.goto(clubUrl);
  await admin.getByPlaceholder("Write a comment").fill("Yes, you're approved: file a room booking from the Requests tab.");
  await admin.getByRole("button", { name: "Post comment" }).click();
  await admin.getByText("file a room booking").waitFor();
  await shot(admin, "admin-reply", { focus: admin.getByText("file a room booking").locator("xpath=ancestor::div[contains(@class,'rounded')][1]"), callout: "New reply" });
}

async function openNewRequest(lead, clubName) {
  await lead.goto(BASE_URL);
  await lead.getByRole("link", { name: clubName }).first().click();
  await lead.getByRole("tab", { name: "Requests" }).click();
  await lead.getByRole("button", { name: "New request" }).click();
  await lead.getByRole("heading", { name: "New request" }).waitFor();
}

async function bookRoom(lead) {
  await openNewRequest(lead, "Robotics Club");
  const roomBooking = lead.getByRole("group", { name: "Type" }).getByText("Room booking", { exact: true });
  await shot(lead, "request-type", { focus: lead.getByRole("group", { name: "Type" }), click: roomBooking });
  await roomBooking.click();
  await lead.getByLabel(/^title/i).fill("Robot build night");
  const room = lead.getByRole("combobox", { name: /^room/i });
  await room.selectOption(await room.locator("option", { hasText: BUSY_ROOM }).getAttribute("value"));
  await lead.getByLabel(/^date/i).fill(BUSY_DAY);
  await lead.getByRole("heading", { name: "New request" }).click(); // no text selection in the still
  const taken = lead.getByText(/^Already booked that day/);
  await taken.waitFor();
  await shot(lead, "taken-times", { focus: taken, callout: "3 bookings that day" });
  await lead.getByLabel(/^start time/i).fill("12:00");
  await lead.getByLabel(/^end time/i).fill("14:00");
  await lead.getByRole("heading", { name: "New request" }).click();
  const save = lead.getByRole("button", { name: "Save draft" });
  await shot(lead, "booking-times", { focus: lead.getByLabel(/^start time/i).locator("xpath=ancestor::div[3]"), click: save });
  await save.click();
  await lead.getByRole("heading", { name: "Robot build night" }).waitFor();
}

async function requestFunding(lead) {
  await openNewRequest(lead, "Robotics Club");
  await lead.getByLabel(/^title/i).fill(FUNDING_TITLE);
  const items = [
    ["Bus to Waterloo", "450.00"],
    ["Competition entry", "200.00"],
    ["Team hotel, two nights", "680.00"],
  ];
  const addItem = lead.getByRole("button", { name: "Add line item" });
  const total = lead.getByText("Total", { exact: false }).locator("xpath=ancestor::div[2]");
  for (const [index, [description, amount]] of items.entries()) {
    if (index > 0) await addItem.click();
    await lead.getByLabel("Description").nth(index).fill(description);
    await lead.getByLabel(/^amount/i).nth(index).fill(amount);
    if (index === 0) await shot(lead, "funding-first-item", { focus: total, click: addItem });
  }
  await lead.getByRole("heading", { name: "New request" }).click();
  const save = lead.getByRole("button", { name: "Save draft" });
  await shot(lead, "funding-total", { focus: total, click: save, callout: "$1,330.00" });
  await save.click();
  await lead.getByRole("heading", { name: FUNDING_TITLE }).waitFor();
  const submit = lead.getByRole("button", { name: "Submit for review" });
  await shot(lead, "funding-submit", { focus: submit, click: submit, callout: "Submitted" });
  await submit.click();
  await lead.getByText("Submitted", { exact: true }).first().waitFor();
}

async function approveInSteps(admin, finance) {
  await admin.goto(`${BASE_URL}/review`);
  const row = admin.getByRole("link", { name: FUNDING_TITLE });
  await shot(admin, "queue-new-request", { focus: row.locator("xpath=ancestor::tr"), click: row, callout: "Waiting for you" });
  await row.click();
  await admin.getByRole("button", { name: "Start review" }).click();
  const approve = admin.getByRole("button", { name: "Approve", exact: true });
  await shot(admin, "request-decisions", { focus: approve.locator("xpath=.."), click: approve });
  await approve.click();
  await confirmDialog(admin, "Approve");

  await finance.goto(`${BASE_URL}/review`);
  await finance.getByRole("link", { name: FUNDING_TITLE }).click();
  await finance.getByRole("heading", { name: FUNDING_TITLE }).waitFor();
  const steps = finance.getByLabel("Approval steps");
  const financeApprove = finance.getByRole("button", { name: "Approve", exact: true });
  await shot(finance, "finance-step", { focus: steps, click: financeApprove, callout: "Step 2 of 2" });
  await financeApprove.click();
  await confirmDialog(finance, "Approve");
  await finance.getByText("Approved", { exact: true }).first().waitFor();
  await shot(finance, "request-approved", { focus: steps, callout: "Approved" });
}

async function seeEverything(admin) {
  await admin.goto(BASE_URL);
  const exportButton = admin.getByRole("button", { name: "Export CSV" });
  await shot(admin, "status-counts", { focus: admin.getByLabel("Clubs by status"), callout: "9 approved" });
  await shot(admin, "export-csv", { focus: exportButton, click: exportButton });
  await admin.evaluate(() => document.querySelectorAll("style").forEach((style) => {
    if (style.textContent.includes("data-sonner-toaster")) style.remove();
  }));
  const download = admin.waitForEvent("download");
  await exportButton.click();
  await download;
  const toast = admin.locator("[data-sonner-toast]").first();
  await toast.waitFor();
  await shot(admin, "export-done", { focus: toast, callout: "clubs.csv" });
  await hideToasts(admin);

  await admin.goto(`${BASE_URL}/activity`);
  const clubButton = admin.getByRole("button", { name: "Robotics Club" }).first();
  await shot(admin, "activity-log", { focus: admin.getByRole("table"), click: clubButton });
  await clubButton.click();
  const chip = admin.getByText("Club: Robotics Club");
  await chip.waitFor();
  await shot(admin, "activity-filtered", { focus: chip.locator("xpath=ancestor::div[2]"), callout: "Robotics Club" });

  await admin.goto(`${BASE_URL}/users`);
  const role = admin.getByLabel("Role for Nadia Haddad");
  await shot(admin, "users", { focus: role.locator("xpath=ancestor::tr"), click: role });
  const changed = admin.waitForResponse((response) => response.url().includes("/role") && response.ok());
  await role.selectOption({ label: "Finance approver" });
  await changed;
  await shot(admin, "role-changed", { focus: role.locator("xpath=ancestor::tr"), callout: "Finance approver" });
}

async function gridTiles(browser, admin) {
  await admin.goto(`${BASE_URL}/review`);
  await shot(admin, "review-queue", { focus: admin.getByRole("table").first() });

  await admin.getByRole("link", { name: "Pitch night catering" }).click();
  await admin.getByRole("button", { name: "Start review" }).click();
  await admin.getByRole("button", { name: "Request changes" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Please add the caterer's quote for 80 people.");
  await shot(admin, "request-changes", { focus: dialog });
  await dialog.getByRole("button", { name: "Cancel" }).click();

  const history = admin.getByText("History", { exact: true }).locator("xpath=ancestor::div[contains(@class,'rounded')][1]");
  await shot(admin, "request-history", { focus: history });

  await admin.goto(BASE_URL);
  await admin.getByRole("button", { name: "Toggle theme" }).click();
  await admin.getByRole("table").waitFor();
  await shot(admin, "dark-mode", { focus: admin.getByRole("table") });
  await admin.getByRole("button", { name: "Toggle theme" }).click();

  const phone = await signIn(browser, people.admin, PHONE_VIEWPORT);
  await phone.goto(`${BASE_URL}/review`);
  await shot(phone, "phone", { focus: phone.getByRole("table").first() });
}

await rm(OUTPUT_DIR, { recursive: true, force: true });
await mkdir(OUTPUT_DIR, { recursive: true });
const browser = await chromium.launch();
try {
  const lead = await signIn(browser, people.lead);
  const admin = await signIn(browser, people.admin);
  const finance = await signIn(browser, people.finance);
  const clubUrl = await registerClub(lead);
  await reviewClub(admin, clubUrl);
  await discuss(lead, admin, clubUrl);
  await bookRoom(lead);
  await requestFunding(lead);
  await approveInSteps(admin, finance);
  await seeEverything(admin);
  await gridTiles(browser, admin);
} finally {
  await browser.close();
}
await writeFile(`${OUTPUT_DIR}shots.json`, `${JSON.stringify(shots, null, 2)}\n`);
console.log(`Saved ${shots.length} shots to demo/trailer/public/shots/`);
