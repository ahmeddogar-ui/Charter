import type { ReactNode } from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { LightSweep, RoleTag } from "./effects";
import { GRID_TILES } from "./plan";
import { ScreenPanel } from "./ScreenPanel";
import {
  requireShot,
  shotImage,
  type ShotIndex,
  type ShotRecord,
} from "./shots";
import { COLORS, fontFamily, type EnergySettings, type Role } from "./theme";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const SMOOTH = Easing.bezier(0.16, 1, 0.3, 1);
const WHIP_FRAMES = 5;
const WHIP_DISTANCE = 520;
const MAIN_PANEL_WIDTH = 1380;
const SPLIT_PANEL_WIDTH = 820;

/** The camera's move around a panel: a slow push-in and orbit, a punch at the
 * click, and a whip-pan in at a section's start and out at its end. */
const Camera = ({
  frames,
  energy,
  whipIn,
  whipOut,
  punchAt,
  children,
}: {
  readonly frames: number;
  readonly energy: EnergySettings;
  readonly whipIn: boolean;
  readonly whipOut: boolean;
  readonly punchAt: number | null;
  readonly children: ReactNode;
}) => {
  const frame = useCurrentFrame();
  const whipInOffset =
    whipIn && energy.whip
      ? interpolate(frame, [0, WHIP_FRAMES], [WHIP_DISTANCE, 0], {
          ...CLAMP,
          easing: SMOOTH,
        })
      : 0;
  const whipOutOffset =
    whipOut && energy.whip
      ? interpolate(
          frame,
          [frames - WHIP_FRAMES, frames],
          [0, -WHIP_DISTANCE],
          CLAMP,
        )
      : 0;
  const offset = whipInOffset + whipOutOffset;
  const fade = energy.whip
    ? 1
    : Math.min(
        whipIn ? interpolate(frame, [0, 4], [0, 1], CLAMP) : 1,
        whipOut ? interpolate(frame, [frames - 4, frames], [1, 0], CLAMP) : 1,
      );
  const punch =
    punchAt === null
      ? 0
      : interpolate(
          frame,
          [punchAt, punchAt + 3, punchAt + 9],
          [0, energy.punch * 1.4, energy.punch],
          CLAMP,
        );
  return (
    <AbsoluteFill
      style={{
        perspective: 2200,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <div
        style={{
          translate: `${offset}px ${interpolate(frame, [0, frames], [12, -12])}px`,
          scale: interpolate(frame, [0, frames], [0.94, 1]) + punch,
          rotate: `y ${interpolate(frame, [0, frames], [energy.tilt, energy.tilt * 0.35])}deg`,
          filter: `blur(${Math.abs(offset) / 22}px)`,
          opacity: fade,
          marginTop: -40,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};

export const ShotScene = ({
  record,
  role,
  roleChanged,
  frames,
  energy,
  whipIn,
  whipOut,
}: {
  readonly record: ShotRecord;
  readonly role: Role;
  readonly roleChanged: boolean;
  readonly frames: number;
  readonly energy: EnergySettings;
  readonly whipIn: boolean;
  readonly whipOut: boolean;
}) => (
  <AbsoluteFill>
    <Camera
      frames={frames}
      energy={energy}
      whipIn={whipIn}
      whipOut={whipOut}
      punchAt={record.click ? Math.round(frames * 0.8) : null}
    >
      <ScreenPanel
        record={record}
        frames={frames}
        width={MAIN_PANEL_WIDTH}
        energy={energy}
        showCursor
        showCallout
      />
    </Camera>
    <RoleTag role={role} animate={roleChanged} style={{ left: 110, top: 56 }} />
  </AbsoluteFill>
);

/** The lead submits on the left; the request lands in the admin's queue on the right. */
export const SplitScene = ({
  left,
  right,
  frames,
  energy,
}: {
  readonly left: ShotRecord;
  readonly right: ShotRecord;
  readonly frames: number;
  readonly energy: EnergySettings;
}) => {
  const frame = useCurrentFrame();
  const arrive = Math.round(frames * 0.45);
  return (
    <AbsoluteFill style={{ perspective: 2000 }}>
      {[
        {
          record: left,
          role: "Club lead" as const,
          x: 90,
          rotateY: 9,
          delay: 0,
        },
        {
          record: right,
          role: "Admin" as const,
          x: 1010,
          rotateY: -9,
          delay: arrive,
        },
      ].map(({ record, role, x, rotateY, delay }) => (
        <div key={record.name}>
          <div
            style={{
              position: "absolute",
              left: x,
              top: 230,
              rotate: `y ${rotateY}deg`,
              translate: interpolate(frame, [0, 8], ["0px 60px", "0px 0px"], {
                ...CLAMP,
                easing: SMOOTH,
              }),
              opacity: interpolate(frame, [0, 6], [0, 1], CLAMP),
            }}
          >
            <SplitPanel
              record={record}
              frames={frames}
              energy={energy}
              delay={delay}
            />
          </div>
          <RoleTag role={role} animate style={{ left: x + 10, top: 150 }} />
        </div>
      ))}
      <div
        style={{
          position: "absolute",
          left: 880,
          top: 480,
          width: 160,
          height: 8,
          borderRadius: 8,
          background: `linear-gradient(90deg, transparent, ${COLORS.accent})`,
          boxShadow: `0 0 24px ${COLORS.accent}`,
          scale: `${interpolate(frame, [arrive - 6, arrive], [0, 1], CLAMP)} 1`,
          transformOrigin: "left center",
          opacity: interpolate(frame, [arrive + 6, arrive + 14], [1, 0], CLAMP),
        }}
      />
    </AbsoluteFill>
  );
};

// The right-hand panel waits until the request arrives, then plays its shot.
const SplitPanel = ({
  record,
  frames,
  energy,
  delay,
}: {
  readonly record: ShotRecord;
  readonly frames: number;
  readonly energy: EnergySettings;
  readonly delay: number;
}) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        filter: `brightness(${interpolate(frame, [delay - 4, delay], [0.55, 1], CLAMP)})`,
      }}
    >
      <ScreenPanel
        record={record}
        frames={frames}
        width={SPLIT_PANEL_WIDTH}
        energy={energy}
        showCursor={delay === 0}
        showCallout={delay > 0}
      />
    </div>
  );
};

const GRID_COLUMNS = 4;
const TILE_WIDTH = 390;
const TILE_HEIGHT = 228;
const TILE_GAP = 26;
const TILE_STAGGER = 2.4; // frames: about 80 ms

/** A wall of real screens flying in from depth, one after another. */
export const GridScene = ({
  shots,
  energy,
}: {
  readonly shots: ShotIndex;
  readonly energy: EnergySettings;
}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <div
        style={{
          display: "grid",

          gridTemplateColumns: `repeat(${GRID_COLUMNS}, ${TILE_WIDTH}px)`,
          gap: TILE_GAP,
          scale: interpolate(frame, [0, 60], [0.96, 1.02]),
        }}
      >
        {GRID_TILES.map(({ shot, label }, index) => {
          const start = index * TILE_STAGGER;
          const record = requireShot(shots, shot);
          const focus = record.focus;
          const position = focus
            ? `${((focus.x + focus.width / 2) / record.viewport.width) * 100}% ${((focus.y + focus.height / 2) / record.viewport.height) * 100}%`
            : "center";
          return (
            <div
              key={shot}
              style={{
                opacity: interpolate(frame, [start, start + 5], [0, 1], CLAMP),
                // Each tile has its own perspective, with no shared 3D context:
                // tiles sorted in one context went hazy once they settled.
                transform: `perspective(1600px) translateZ(${interpolate(frame, [start, start + 12], [-900, 0], { ...CLAMP, easing: SMOOTH })}px) rotateX(${interpolate(frame, [start, start + 12], [25, 0], { ...CLAMP, easing: SMOOTH })}deg)`,
              }}
            >
              <div
                style={{
                  position: "relative",
                  width: TILE_WIDTH,
                  height: TILE_HEIGHT,
                  borderRadius: 16,
                  overflow: "hidden",
                  backgroundColor: "white",
                  boxShadow: `0 0 0 2px ${COLORS.brandLight}66, 0 0 40px ${COLORS.brand}77, 0 30px 60px ${COLORS.night}`,
                }}
              >
                <Img
                  src={shotImage(shot)}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    objectPosition: position,
                    scale: 1.25,
                  }}
                />
                {energy.sweep && <LightSweep start={start + 8} duration={16} />}
              </div>
              <div
                style={{
                  fontFamily,
                  fontWeight: 800,
                  fontSize: 30,
                  color: COLORS.text,
                  marginTop: 10,
                }}
              >
                {label}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const TITLE_LETTER_STAGGER = 1.2;

export const TitleScene = ({ energy }: { readonly energy: EnergySettings }) => {
  const frame = useCurrentFrame();
  const title = "Club Operations Platform";
  return (
    <AbsoluteFill
      style={{ justifyContent: "center", alignItems: "center", fontFamily }}
    >
      <div
        style={{
          position: "relative",
          fontWeight: 800,
          fontSize: 136,
          letterSpacing: -3,
          color: COLORS.text,
          textShadow: `0 0 60px ${COLORS.brand}`,
        }}
      >
        {[...title].map((letter, index) => {
          const start = index * TITLE_LETTER_STAGGER;
          return (
            <span
              key={index}
              style={{
                display: "inline-block",
                whiteSpace: "pre",
                opacity: interpolate(frame, [start, start + 6], [0, 1], CLAMP),
                translate: interpolate(
                  frame,
                  [start, start + 12],
                  ["0px 80px", "0px 0px"],
                  { ...CLAMP, easing: SMOOTH },
                ),
                filter: `blur(${interpolate(frame, [start, start + 10], [14, 0], CLAMP)}px)`,
              }}
            >
              {letter}
            </span>
          );
        })}
        {energy.sweep && (
          // A glint across the letters themselves: the same text, clipped
          // to a moving band of light.
          <div
            aria-hidden
            style={{
              position: "absolute",
              inset: 0,
              color: "transparent",
              textShadow: "none",
              backgroundImage:
                "linear-gradient(100deg, transparent 42%, rgba(255,255,255,0.95) 50%, transparent 58%)",
              backgroundSize: "300% 100%",
              backgroundPosition: `${interpolate(frame, [26, 46], [100, 0], CLAMP)}% 0%`,
              backgroundClip: "text",
              WebkitBackgroundClip: "text",
            }}
          >
            {[...title].map((letter, index) => (
              <span
                key={index}
                style={{ display: "inline-block", whiteSpace: "pre" }}
              >
                {letter}
              </span>
            ))}
          </div>
        )}
      </div>
      <div
        style={{
          marginTop: 24,
          fontWeight: 600,
          fontSize: 48,
          color: COLORS.muted,
          opacity: interpolate(frame, [24, 34], [0, 1], CLAMP),
          translate: interpolate(frame, [24, 36], ["0px 24px", "0px 0px"], {
            ...CLAMP,
            easing: SMOOTH,
          }),
        }}
      >
        Every club, request and approval in one place
      </div>
    </AbsoluteFill>
  );
};

export const EndScene = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        fontFamily,
        gap: 26,
      }}
    >
      <Img
        src={staticFile("logo-icon.svg")}
        style={{
          width: 120,
          height: 120,
          filter: `drop-shadow(0 0 40px ${COLORS.brand})`,
          scale: interpolate(frame, [0, 12], [0.6, 1], {
            ...CLAMP,
            easing: Easing.spring({ damping: 10 }),
          }),
        }}
      />
      <div
        style={{
          fontWeight: 800,
          fontSize: 104,
          letterSpacing: -2,
          color: COLORS.text,
          textShadow: `0 0 50px ${COLORS.brand}`,
        }}
      >
        Club Operations Platform
      </div>
      <div style={{ fontWeight: 600, fontSize: 46, color: COLORS.muted }}>
        Run every student club from registration to approval
      </div>
      <div
        style={{
          marginTop: 10,
          padding: "16px 34px",
          borderRadius: 999,
          border: `2px solid ${COLORS.accent}`,
          color: COLORS.accent,
          fontWeight: 700,
          fontSize: 34,
          boxShadow: `0 0 30px ${COLORS.accent}55`,
          opacity: interpolate(frame, [8, 16], [0, 1], CLAMP),
        }}
      >
        Live demo: link coming soon
      </div>
    </AbsoluteFill>
  );
};
