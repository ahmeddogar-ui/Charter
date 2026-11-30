// A read-heavy mix for the room-schedule cache: 90% of requests are reads,
// 10% are booking writes, and most schedule reads go to a few hot pages, as
// when most leads look at the popular rooms for the next few days.
//
//   BASE_URL=http://localhost:8000 RATE=100 DURATION=2m k6 run load/read-heavy.js
//
// Each iteration is two requests: a read visit (who am I, then one room-day
// schedule) or, one time in ten, a write visit (file a booking, submit it).
// Creating the draft clears that room-day's cached schedule, like any
// booking write, so the hot keys are invalidated throughout the run.
import http from "k6/http";
import { check, fail } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:8000";
const DAY_MS = 24 * 60 * 60 * 1000;
const WRITE_SHARE = 0.1;
// Hot pages: the first HOT_ROOMS rooms over the next HOT_DAYS days.
const HOT_ROOMS = 4;
const HOT_DAYS = 3;
const HOT_SHARE = 0.8;
const PLANNING_HORIZON_DAYS = 30;
const RATE = Number(__ENV.RATE || 100);

export const options = {
  // A fixed arrival rate (iterations per second): the same load whether the
  // cache is on or off, so the two runs compare like for like.
  scenarios: {
    read_heavy: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: __ENV.DURATION || "2m",
      preAllocatedVUs: RATE * 2,
      maxVUs: RATE * 10,
    },
  },
  summaryTrendStats: ["avg", "med", "p(95)", "max"],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    // Listed only so k6 reports each kind separately.
    "http_req_duration{name:room schedule}": ["p(95)<5000"],
    "http_req_duration{name:me}": ["p(95)<5000"],
    "http_req_duration{name:write}": ["p(95)<5000"],
  },
};

// A slot someone else took first is a correct 409, not a failure.
http.setResponseCallback(http.expectedStatuses(200, 201, 409));

export function setup() {
  const login = http.post(`${BASE_URL}/api/auth/login`, {
    username: "load-lead@example.com",
    password: "load-password",
  });
  if (login.status !== 200) fail(`login: ${login.status}`);
  const token = login.json("access_token");
  const headers = { Authorization: `Bearer ${token}` };
  const rooms = http.get(`${BASE_URL}/api/rooms`, { headers }).json();
  const clubs = http.get(`${BASE_URL}/api/clubs?status=approved&limit=1`, { headers }).json();
  if (!clubs.items.length) fail("seed-load data missing: no approved club for the lead");
  return { token, roomIds: rooms.map((room) => room.id), clubId: clubs.items[0].id };
}

function randomInt(below) {
  return Math.floor(Math.random() * below);
}

function dayAhead(days) {
  return new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
}

// Mostly a hot room-day, sometimes anywhere in the planning horizon.
function pickRoomDay(roomIds) {
  if (Math.random() < HOT_SHARE) {
    return { roomId: roomIds[randomInt(HOT_ROOMS)], day: dayAhead(1 + randomInt(HOT_DAYS)) };
  }
  return {
    roomId: roomIds[randomInt(roomIds.length)],
    day: dayAhead(1 + randomInt(PLANNING_HORIZON_DAYS)),
  };
}

function request(method, path, token, name, body) {
  return http.request(method, `${BASE_URL}${path}`, body && JSON.stringify(body), {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    tags: { name },
  });
}

function readVisit({ token, roomIds }) {
  request("GET", "/api/auth/me", token, "me");
  const { roomId, day } = pickRoomDay(roomIds);
  const schedule = request("GET", `/api/rooms/${roomId}/bookings?day=${day}`, token, "room schedule");
  check(schedule, { "schedule 200": (r) => r.status === 200 });
}

// A one-hour booking on a (mostly hot) room-day, then its submit.
function writeVisit({ token, roomIds, clubId }) {
  const { roomId, day } = pickRoomDay(roomIds);
  const start = new Date(`${day}T00:00:00Z`);
  start.setUTCHours(13 + randomInt(10));
  const created = request("POST", `/api/clubs/${clubId}/requests`, token, "write", {
    title: "Load test booking",
    details: {
      request_type: "room_booking",
      room_id: roomId,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 60 * 60 * 1000).toISOString(),
    },
  });
  if (created.status === 201) {
    request("POST", `/api/requests/${created.json("id")}/submit`, token, "write");
  }
}

export default function (data) {
  if (Math.random() < WRITE_SHARE) writeVisit(data);
  else readVisit(data);
}
