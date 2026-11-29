import { staticFile } from "remotion";

// Written by capture.mjs: one record per still in public/shots/.
export type Box = { x: number; y: number; width: number; height: number };

export type ShotRecord = {
  name: string;
  viewport: { width: number; height: number };
  focus: Box | null;
  click: Box | null;
  callout: string | null;
};

export type ShotIndex = Record<string, ShotRecord>;

export async function loadShotIndex(): Promise<ShotIndex> {
  const response = await fetch(staticFile("shots/shots.json"));
  if (!response.ok) {
    throw new Error(
      `No captured shots (${response.status}): run capture.mjs first, see the README`,
    );
  }
  const records: ShotRecord[] = await response.json();
  return Object.fromEntries(records.map((record) => [record.name, record]));
}

export function shotImage(name: string): string {
  return staticFile(`shots/${name}.png`);
}

export function requireShot(shots: ShotIndex, name: string): ShotRecord {
  const record = shots[name];
  if (!record) {
    throw new Error(`Shot "${name}" is not in shots.json: re-run capture.mjs`);
  }
  return record;
}
