// Captures the README's screenshots into docs/screenshots/, all at one size,
// from a fresh seed-demo database:
//
//   node demo/capture-screenshots.mjs              # app at http://localhost:8000
//   BASE_URL=http://localhost:8010 node demo/capture-screenshots.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// Playwright is installed with the frontend's dev dependencies.
const require = createRequire(new URL("../frontend/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const BASE_URL = process.env.BASE_URL || "http://localhost:8000";
const OUTPUT_DIR = fileURLToPath(new URL("../docs/screenshots/", import.meta.url));
const PASSWORD = "demo-password";
const VIEWPORT = { width: 1280, height: 800 };
// seed-demo books DH 2060 seven days ahead, 18:00-21:00 (app/seed.py).
const TAKEN_ROOM = "DH 2060";
const TAKEN_DAY = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toLocaleDateString("en-CA");
// seed-demo's funding request past the admin's step, waiting for finance.
const TWO_STEP_REQUEST = "Hackathon prizes";

async function signIn(page, email) {
  await page.goto(`${BASE_URL}/signin`);
  await page.getByLabel(/^email/i).fill(email);
  await page.getByLabel(/^password/i).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"));
}

async function capture(page, name) {
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${OUTPUT_DIR}${name}.png` });
  console.log(`Saved docs/screenshots/${name}.png`);
}

async function bookingForm(page) {
  await signIn(page, "demo-lead@example.com");
  await page.getByRole("link", { name: "Robotics Club" }).first().click();
  await page.getByRole("tab", { name: "Requests" }).click();
  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("group", { name: "Type" }).getByText("Room booking", { exact: true }).click();
  await page.getByLabel(/^title/i).fill("Robot build night");
  const room = page.getByRole("combobox", { name: /^room/i });
  await room.selectOption(await room.locator("option", { hasText: TAKEN_ROOM }).getAttribute("value"));
  await page.getByLabel(/^date/i).fill(TAKEN_DAY);
  await page.getByText(/^Already booked that day/).waitFor();
  await page.getByLabel(/^start time/i).fill("15:00");
  await page.getByLabel(/^end time/i).fill("17:00");
  await page.getByRole("heading", { name: "New request" }).click(); // blur the field
  await capture(page, "booking-form-taken-times");
}

async function reviewQueue(page) {
  await signIn(page, "demo-admin@example.com");
  await page.goto(`${BASE_URL}/review`);
  await capture(page, "review-queue");
}

async function twoStepApproval(page) {
  await signIn(page, "demo-finance@example.com");
  await page.goto(`${BASE_URL}/review`);
  await page.getByRole("link", { name: TWO_STEP_REQUEST }).click();
  await page.getByRole("heading", { name: TWO_STEP_REQUEST }).waitFor();
  // Scroll so both approval steps show: the admin's done, finance's waiting.
  await page
    .getByText("Approvals", { exact: true })
    .evaluate((heading) => heading.scrollIntoView({ block: "center" }));
  await capture(page, "request-two-step-approval");
}

async function activityLog(page) {
  await signIn(page, "demo-admin@example.com");
  await page.goto(`${BASE_URL}/activity`);
  await page.getByRole("table").waitFor();
  await capture(page, "activity-log");
}

const browser = await chromium.launch();
try {
  for (const shot of [bookingForm, reviewQueue, twoStepApproval, activityLog]) {
    // A fresh context per shot: each signs in as its own person.
    const context = await browser.newContext({ viewport: VIEWPORT });
    await shot(await context.newPage());
    await context.close();
  }
} finally {
  await browser.close();
}
