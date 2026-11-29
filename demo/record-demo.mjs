// Records docs/demo.webm: about 90 seconds of the app at a human pace.
// A lead files a room booking and a funding request, a second club is refused
// the same slot, an admin approves both, finance gives the funding its second
// approval, and the activity log shows it all. The README links the shorter
// trailer (demo/trailer/) instead; this is the full walkthrough.
//
//   node demo/record-demo.mjs              # app at http://localhost:8000
//   BASE_URL=http://localhost:8001 node demo/record-demo.mjs
import { createRequire } from "node:module";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Playwright is installed with the frontend's dev dependencies.
const require = createRequire(new URL("../frontend/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const BASE_URL = process.env.BASE_URL || "http://localhost:8000";
const OUTPUT = fileURLToPath(new URL("../docs/demo.webm", import.meta.url));
const PASSWORD = "demo-password";
const VIEWPORT = { width: 1280, height: 800 };
const ROOM = "DV 2074";
// Ten days ahead, clear of the seed-demo bookings.
const BOOKING_DAY = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toLocaleDateString("en-CA");
const BOOKING_TITLE = "Robot build night";
const FUNDING_TITLE = "Regional competition travel";

const people = {
  lead: { email: "demo-lead@example.com", name: "Demo Lead" },
  otherLead: { email: "priya.patel@example.com", name: "Priya Patel" },
  admin: { email: "demo-admin@example.com", name: "Demo Admin" },
  finance: { email: "demo-finance@example.com", name: "Demo Finance" },
};

const pause = (page, ms = 900) => page.waitForTimeout(ms);

async function type(page, locator, text) {
  await locator.click();
  await locator.pressSequentially(text, { delay: 35 });
}

async function signIn(page, person) {
  await page.goto(`${BASE_URL}/signin`);
  await type(page, page.getByLabel(/^email/i), person.email);
  await page.getByLabel(/^password/i).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.getByRole("button", { name: person.name }).waitFor();
  await pause(page);
}

async function signOut(page, person) {
  await page.getByRole("button", { name: person.name }).click();
  await page.getByRole("menuitem", { name: /sign out/i }).click();
  await page.getByRole("heading", { name: "Sign In" }).waitFor();
}

async function openNewRequest(page, clubName) {
  await page.getByRole("link", { name: clubName }).first().click();
  await page.getByRole("tab", { name: "Requests" }).click();
  await pause(page, 600);
  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("heading", { name: "New request" }).waitFor();
}

async function fileBooking(page, clubName, title) {
  await openNewRequest(page, clubName);
  // The radio itself is visually hidden behind its label, so click the label
  // as a person would, inside the form's "Type" group (the Requests table
  // also says "Room booking").
  await page.getByRole("group", { name: "Type" }).getByText("Room booking", { exact: true }).click();
  await type(page, page.getByLabel(/^title/i), title);
  const room = page.getByRole("combobox", { name: /^room/i });
  const roomValue = await room.locator("option", { hasText: ROOM }).getAttribute("value");
  await room.selectOption(roomValue);
  await page.getByLabel(/^date/i).fill(BOOKING_DAY);
  await pause(page, 1500); // the room's taken times for the day appear here
  await page.getByLabel(/^start time/i).fill("18:00");
  await page.getByLabel(/^end time/i).fill("20:00");
  await pause(page, 600);
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByRole("heading", { name: title }).waitFor();
  await page.getByRole("button", { name: "Submit for review" }).click();
}

async function fileFunding(page, clubName) {
  await openNewRequest(page, clubName);
  await type(page, page.getByLabel(/^title/i), FUNDING_TITLE);
  await type(page, page.getByLabel("Description"), "Bus to Waterloo");
  await type(page, page.getByLabel(/^amount/i), "450.00");
  await page.getByRole("button", { name: "Add line item" }).click();
  await type(page, page.getByLabel("Description").nth(1), "Competition entry");
  await type(page, page.getByLabel(/^amount/i).nth(1), "200.00");
  await pause(page);
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByRole("heading", { name: FUNDING_TITLE }).waitFor();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.getByText("Submitted", { exact: true }).first().waitFor();
  await pause(page);
}

async function approveFromQueue(page, title, { startReview }) {
  await page.goto(`${BASE_URL}/review`);
  await pause(page);
  await page.getByRole("link", { name: title }).click();
  await pause(page, 700);
  if (startReview) {
    await page.getByRole("button", { name: "Start review" }).click();
    await pause(page, 700);
  }
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await pause(page, 1200);
}

async function record(page) {
  await signIn(page, people.lead);
  await fileBooking(page, "Robotics Club", BOOKING_TITLE);
  await page.getByText("Submitted", { exact: true }).first().waitFor();
  await pause(page);
  await page.goto(BASE_URL);
  await fileFunding(page, "Robotics Club");
  await signOut(page, people.lead);

  await signIn(page, people.otherLead);
  await fileBooking(page, "Coding Club", "Hack night");
  await page.getByText(/is already booked for part of that time/).waitFor();
  await pause(page, 2500);
  await signOut(page, people.otherLead);

  await signIn(page, people.admin);
  await approveFromQueue(page, BOOKING_TITLE, { startReview: true });
  await approveFromQueue(page, FUNDING_TITLE, { startReview: true });
  await signOut(page, people.admin);

  await signIn(page, people.finance);
  await approveFromQueue(page, FUNDING_TITLE, { startReview: false });
  await signOut(page, people.finance);

  await signIn(page, people.admin);
  await page.getByRole("link", { name: "Activity" }).click();
  await page.getByRole("heading", { name: "Activity" }).first().waitFor();
  await pause(page, 4000);
}

const videoDir = await mkdtemp(path.join(tmpdir(), "demo-video-"));
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: VIEWPORT,
  recordVideo: { dir: videoDir, size: VIEWPORT },
});
const page = await context.newPage();
try {
  await record(page);
} finally {
  await context.close(); // writes the video
  await browser.close();
}
await rename(await page.video().path(), OUTPUT);
await rm(videoDir, { recursive: true });
console.log(`Saved ${path.relative(process.cwd(), OUTPUT)}`);
