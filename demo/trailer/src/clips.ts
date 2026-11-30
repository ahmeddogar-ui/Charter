import { Easing, interpolate, staticFile } from "remotion";

// Written by capture.mjs: screencast frames and cursor moves per clip, and
// the stills, all in public/clips/.
type Viewport = { width: number; height: number };
export type CursorPoint = { t: number; x: number; y: number };
export type Clip = {
  viewport: Viewport;
  start: number;
  end: number;
  frames: { file: string; t: number }[];
  cursor: CursorPoint[];
};
export type Recording = {
  clips: Record<string, Clip>;
  stills: Record<string, { viewport: Viewport }>;
};

export const EMPTY_RECORDING: Recording = { clips: {}, stills: {} };

export async function loadRecording(): Promise<Recording> {
  const response = await fetch(staticFile("clips/clips.json"));
  if (!response.ok) {
    throw new Error(
      `No recorded clips (${response.status}): run capture.mjs first, see demo/README.md`,
    );
  }
  return response.json();
}

export function requireClip(recording: Recording, name: string): Clip {
  const clip = recording.clips[name];
  if (!clip)
    throw new Error(`Clip "${name}" is not in clips.json: re-run capture.mjs`);
  return clip;
}

/** The screencast frame on screen at `time` (seconds since the epoch). */
export function frameAt(name: string, clip: Clip, time: number): string {
  let shown = clip.frames[0];
  for (const frame of clip.frames) {
    if (frame.t > time) break;
    shown = frame;
  }
  return staticFile(`clips/${name}/${shown.file}`);
}

/** The cursor at `time`: it eases between logged points and rests between moves. */
export function cursorAt(clip: Clip, time: number): { x: number; y: number } {
  const points = clip.cursor;
  for (let index = points.length - 1; index >= 0; index--) {
    const point = points[index];
    if (point.t > time) continue;
    const next = points[index + 1];
    if (!next) return point;
    const progress = interpolate(time, [point.t, next.t], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.42, 0, 0.58, 1),
    });
    return {
      x: point.x + (next.x - point.x) * progress,
      y: point.y + (next.y - point.y) * progress,
    };
  }
  return points[0];
}

export function stillImage(name: string): string {
  return staticFile(`clips/${name}.png`);
}
