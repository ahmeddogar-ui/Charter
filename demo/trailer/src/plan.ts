import { BEAT, type Role } from "./theme";

// The storyboard: sections of scenes, each a whole number of beats long.
// Shots run 3 beats early on, then 2, then 1, so the middle accelerates.
export type Scene =
  | { kind: "title"; frames: number }
  | { kind: "shot"; shot: string; role: Role; frames: number }
  | { kind: "split"; left: string; right: string; frames: number }
  | { kind: "grid"; frames: number }
  | { kind: "end"; frames: number };

export type Section = { label: string | null; scenes: Scene[] };

const REGISTER: Section = {
  label: "Register clubs",
  scenes: [
    { kind: "shot", shot: "my-clubs", role: "Club lead", frames: 3 * BEAT },
    {
      kind: "shot",
      shot: "new-club-form",
      role: "Club lead",
      frames: 3 * BEAT,
    },
    {
      kind: "shot",
      shot: "link-document",
      role: "Club lead",
      frames: 3 * BEAT,
    },
    {
      kind: "shot",
      shot: "documents-linked",
      role: "Club lead",
      frames: 2 * BEAT,
    },
  ],
};

const REVIEW: Section = {
  label: "Review with clear decisions",
  scenes: [
    {
      kind: "shot",
      shot: "review-requirements",
      role: "Admin",
      frames: 2 * BEAT,
    },
    {
      kind: "shot",
      shot: "approve-with-note",
      role: "Admin",
      frames: 2 * BEAT,
    },
    {
      kind: "shot",
      shot: "requirements-approved",
      role: "Admin",
      frames: 2 * BEAT,
    },
    { kind: "shot", shot: "club-approved", role: "Admin", frames: 2 * BEAT },
  ],
};

const TALK: Section = {
  label: "Talk it through",
  scenes: [
    { kind: "shot", shot: "lead-comment", role: "Club lead", frames: 2 * BEAT },
    { kind: "shot", shot: "admin-reply", role: "Admin", frames: 2 * BEAT },
  ],
};

const BOOK: Section = {
  label: "Book rooms",
  scenes: [
    { kind: "shot", shot: "request-type", role: "Club lead", frames: 2 * BEAT },
    { kind: "shot", shot: "taken-times", role: "Club lead", frames: 2 * BEAT },
    { kind: "shot", shot: "booking-times", role: "Club lead", frames: BEAT },
  ],
};

const FUNDING: Section = {
  label: "Request funding",
  scenes: [
    {
      kind: "shot",
      shot: "funding-first-item",
      role: "Club lead",
      frames: 2 * BEAT,
    },
    {
      kind: "shot",
      shot: "funding-total",
      role: "Club lead",
      frames: 2 * BEAT,
    },
  ],
};

const APPROVE: Section = {
  label: "Approve in steps",
  scenes: [
    {
      kind: "split",
      left: "funding-submit",
      right: "queue-new-request",
      frames: 3 * BEAT,
    },
    { kind: "shot", shot: "request-decisions", role: "Admin", frames: BEAT },
    { kind: "shot", shot: "finance-step", role: "Finance", frames: BEAT },
    { kind: "shot", shot: "request-approved", role: "Finance", frames: BEAT },
  ],
};

const SEE_EVERYTHING: Section = {
  label: "See everything",
  scenes: [
    { kind: "shot", shot: "status-counts", role: "Admin", frames: BEAT },
    { kind: "shot", shot: "export-csv", role: "Admin", frames: BEAT },
    { kind: "shot", shot: "activity-log", role: "Admin", frames: BEAT },
    { kind: "shot", shot: "activity-filtered", role: "Admin", frames: BEAT },
    { kind: "shot", shot: "users", role: "Admin", frames: BEAT },
    { kind: "shot", shot: "role-changed", role: "Admin", frames: BEAT },
  ],
};

export const TRAILER_PLAN: Section[] = [
  { label: null, scenes: [{ kind: "title", frames: 4 * BEAT }] },
  REGISTER,
  REVIEW,
  TALK,
  BOOK,
  FUNDING,
  APPROVE,
  SEE_EVERYTHING,
  { label: null, scenes: [{ kind: "grid", frames: 4 * BEAT }] },
  { label: null, scenes: [{ kind: "end", frames: 3 * BEAT }] },
];

// The README's GIF: registering a club, booking a room, approving in steps.
export const GIF_PLAN: Section[] = [REGISTER, BOOK, APPROVE];

// The grid finale's tiles: a shot and its one- or two-word label.
export const GRID_TILES: { shot: string; label: string }[] = [
  { shot: "review-requirements", label: "Requirement checklist" },
  { shot: "admin-reply", label: "Discussion" },
  { shot: "request-changes", label: "Request changes" },
  { shot: "request-history", label: "Request history" },
  { shot: "export-done", label: "CSV export" },
  { shot: "activity-filtered", label: "Activity filters" },
  { shot: "role-changed", label: "Role management" },
  { shot: "review-queue", label: "Review queue" },
  { shot: "dark-mode", label: "Dark mode" },
  { shot: "phone", label: "Phone layout" },
  { shot: "taken-times", label: "Room schedules" },
  { shot: "funding-total", label: "Funding totals" },
];

// The screens floating behind every shot.
export const BACK_PANELS = [
  "review-queue",
  "activity-log",
  "status-counts",
  "users",
];

export type TimedScene = {
  scene: Scene;
  from: number;
  isSectionStart: boolean;
  isSectionEnd: boolean;
  previousRole: Role | null;
};

export type TimedSection = { section: Section; from: number; frames: number };

export function timeScenes(plan: Section[]): TimedScene[] {
  const timed: TimedScene[] = [];
  let from = 0;
  let previousRole: Role | null = null;
  for (const section of plan) {
    section.scenes.forEach((scene, index) => {
      timed.push({
        scene,
        from,
        isSectionStart: index === 0,
        isSectionEnd: index === section.scenes.length - 1,
        previousRole,
      });
      from += scene.frames;
      previousRole = scene.kind === "shot" ? scene.role : null;
    });
  }
  return timed;
}

export function timeSections(plan: Section[]): TimedSection[] {
  let from = 0;
  return plan.map((section) => {
    const frames = section.scenes.reduce((sum, scene) => sum + scene.frames, 0);
    const timed = { section, from, frames };
    from += frames;
    return timed;
  });
}

export function planFrames(plan: Section[]): number {
  return timeSections(plan).reduce((sum, section) => sum + section.frames, 0);
}
