// Realistic traffic against the seed-load dataset (python -m app.cli
// seed-load): mostly availability checks and list views, plus booking and
// approval writes that clear cached room schedules during the run.
//
//   k6 run load/club-traffic.js                     # http://localhost:8000
//   BASE_URL=http://host:8000 VUS=50 DURATION=1m k6 run load/club-traffic.js
//   RATE=40 DURATION=1m k6 run load/club-traffic.js  # 40 iterations/s
import http from "k6/http";
import { check, fail, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:8000";
const PASSWORD = "load-password";
const DAY_MS = 24 * 60 * 60 * 1000;
// Leads plan bookings for the coming weeks.
const PLANNING_HORIZON_DAYS = 30;
// Admins work through the first pages of a long queue, not only its head.
const QUEUE_DEPTH = 200;

const ENDPOINTS = ["room schedule", "rooms", "clubs", "requests", "activity", "me", "write"];

// RATE switches to an open model: RATE iterations start every second however
// slow responses get. With fixed VUs, throughput is capped by VUs and think
// time, so it cannot show the highest load a configuration sustains.
const RATE = Number(__ENV.RATE);
const DURATION = __ENV.DURATION || "2m";
const load = RATE
  ? {
      scenarios: {
        arrivals: {
          executor: "constant-arrival-rate",
          rate: RATE,
          timeUnit: "1s",
          duration: DURATION,
          preAllocatedVUs: RATE * 3,
          maxVUs: RATE * 10,
        },
      },
    }
  : { vus: Number(__ENV.VUS || 100), duration: DURATION };

export const options = {
  ...load,
  summaryTrendStats: ["avg", "med", "p(95)", "max"],
  // A threshold per endpoint only makes k6 report each one separately.
  thresholds: Object.fromEntries([
    ["http_req_failed", ["rate<0.01"]],
    ...ENDPOINTS.map((name) => [`http_req_duration{name:${name}}`, ["p(95)<5000"]]),
  ]),
};

// A booking that clashes, or an approval someone else made first, is a
// correct 409, not a failure.
http.setResponseCallback(http.expectedStatuses(200, 201, 409));

function login(email) {
  const response = http.post(
    `${BASE_URL}/api/auth/login`,
    { username: email, password: PASSWORD },
    { tags: { name: "login" } },
  );
  if (response.status !== 200) fail(`login ${email}: ${response.status}`);
  return response.json("access_token");
}

export function setup() {
  const tokens = {
    lead: login("load-lead@example.com"),
    admin: login("load-admin@example.com"),
    finance: login("load-finance@example.com"),
  };
  const rooms = get("/api/rooms", tokens.lead, "rooms").json();
  const clubs = get("/api/clubs?status=approved&limit=1", tokens.lead, "clubs").json();
  if (!clubs.items.length) fail("seed-load data missing: no approved club for the lead");
  return { tokens, roomIds: rooms.map((room) => room.id), clubId: clubs.items[0].id };
}

function get(path, token, name) {
  return http.get(`${BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { name },
  });
}

function post(path, token, body) {
  return http.post(`${BASE_URL}${path}`, body && JSON.stringify(body), {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    tags: { name: "write" },
  });
}

function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function randomInt(below) {
  return Math.floor(Math.random() * below);
}

function upcomingDay() {
  const day = new Date(Date.now() + (1 + randomInt(PLANNING_HORIZON_DAYS)) * DAY_MS);
  return day.toISOString().slice(0, 10);
}

// The booking form: rooms, then the chosen room's day, then another day.
function planBooking({ tokens, roomIds }) {
  get("/api/auth/me", tokens.lead, "me");
  get("/api/rooms", tokens.lead, "rooms");
  for (let look = 0; look < 2; look++) {
    const response = get(
      `/api/rooms/${pick(roomIds)}/bookings?day=${upcomingDay()}`,
      tokens.lead,
      "room schedule",
    );
    check(response, { "schedule 200": (r) => r.status === 200 });
  }
}

function adminReview({ tokens }) {
  get("/api/auth/me", tokens.admin, "me");
  get("/api/clubs?limit=20&status=submitted", tokens.admin, "clubs");
  get("/api/requests?awaiting_me=true&limit=20", tokens.admin, "requests");
  get("/api/activity?limit=20", tokens.admin, "activity");
}

function leadBrowse({ tokens, clubId }) {
  get("/api/auth/me", tokens.lead, "me");
  get("/api/clubs?limit=20", tokens.lead, "clubs");
  get(`/api/requests?club_id=${clubId}&limit=20`, tokens.lead, "requests");
}

function financeQueue({ tokens }) {
  get("/api/auth/me", tokens.finance, "me");
  get("/api/requests?awaiting_me=true&limit=20", tokens.finance, "requests");
}

// File and submit a one-hour booking in the coming weeks; a clash is a 409.
function book({ tokens, roomIds, clubId }) {
  const start = new Date(`${upcomingDay()}T00:00:00Z`);
  start.setUTCHours(13 + randomInt(10));
  const created = post(`/api/clubs/${clubId}/requests`, tokens.lead, {
    title: "Load test booking",
    details: {
      request_type: "room_booking",
      room_id: pick(roomIds),
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 60 * 60 * 1000).toISOString(),
    },
  });
  if (created.status === 201) post(`/api/requests/${created.json("id")}/submit`, tokens.lead);
}

// Take a request from the admin's queue: start its review, approve it.
function approve({ tokens }) {
  const queue = get(
    `/api/requests?awaiting_me=true&limit=1&offset=${randomInt(QUEUE_DEPTH)}`,
    tokens.admin,
    "requests",
  );
  const [request] = queue.json("items") || [];
  if (!request) return;
  if (request.status === "submitted") {
    post(`/api/requests/${request.id}/start-review`, tokens.admin);
  }
  post(`/api/requests/${request.id}/approve`, tokens.admin, { note: null });
}

// Share of iterations per kind of visit, summing to 1.
const VISITS = [
  [0.5, planBooking],
  [0.2, adminReview],
  [0.12, leadBrowse],
  [0.08, financeQueue],
  [0.06, book],
  [0.04, approve],
];

export default function (data) {
  let roll = Math.random();
  for (const [share, visit] of VISITS) {
    roll -= share;
    if (roll < 0) {
      visit(data);
      break;
    }
  }
  // Think time between pages, as a person clicking through the app.
  sleep(0.5 + Math.random());
}
