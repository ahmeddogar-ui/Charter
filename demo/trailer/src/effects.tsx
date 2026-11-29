import type { CSSProperties } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { COLORS, fontFamily, ROLE_COLORS, type Role } from "./theme";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const BOUNCE = Easing.spring({ damping: 9, stiffness: 160 });
const SMOOTH = Easing.bezier(0.16, 1, 0.3, 1);

export type Point = { x: number; y: number };

// An enlarged cursor that glides to `to` between `moveFrom` and `clickAt`,
// then clicks with a ripple.
export const Cursor = ({
  from,
  to,
  moveFrom,
  clickAt,
}: {
  readonly from: Point;
  readonly to: Point;
  readonly moveFrom: number;
  readonly clickAt: number;
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [moveFrom, clickAt], [0, 1], {
    ...CLAMP,
    easing: Easing.bezier(0.45, 0, 0.2, 1),
  });
  const x = from.x + (to.x - from.x) * progress;
  const y = from.y + (to.y - from.y) * progress;
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: to.x - 60,
          top: to.y - 60,
          width: 120,
          height: 120,
          borderRadius: 120,
          border: `4px solid ${COLORS.accent}`,
          boxShadow: `0 0 30px ${COLORS.accent}`,
          opacity: interpolate(
            frame,
            [clickAt - 1, clickAt, clickAt + 10],
            [0, 0.9, 0],
            CLAMP,
          ),
          scale: interpolate(frame, [clickAt, clickAt + 10], [0.2, 1.4], CLAMP),
        }}
      />
      <svg
        width="56"
        height="56"
        viewBox="0 0 24 24"
        style={{
          position: "absolute",
          left: x - 6,
          top: y - 4,
          opacity: interpolate(frame, [moveFrom - 4, moveFrom], [0, 1], CLAMP),
          scale: interpolate(
            frame,
            [clickAt, clickAt + 3, clickAt + 7],
            [1, 0.82, 1],
            CLAMP,
          ),
          filter: `drop-shadow(0 6px 14px ${COLORS.night})`,
        }}
      >
        <path
          d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.9L4 19z"
          fill="white"
          stroke={COLORS.night}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </>
  );
};

// A glowing outline on the element the shot is about.
export const FocusGlow = ({
  box,
  appearAt,
}: {
  readonly box: { left: number; top: number; width: number; height: number };
  readonly appearAt: number;
}) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: "absolute",
        ...box,
        borderRadius: 14,
        border: `3px solid ${COLORS.brandLight}`,
        boxShadow: `0 0 0 6px ${COLORS.brand}33, 0 0 40px ${COLORS.brand}AA`,
        opacity: interpolate(frame, [appearAt, appearAt + 6], [0, 1], CLAMP),
      }}
    />
  );
};

// "9 approved", "$1,330.00", "6 of 6 approved": the first number counts up.
const NUMBER = /\$?\d[\d,]*(\.\d+)?/;

function countUp(text: string, progress: number): string {
  const match = text.match(NUMBER);
  if (!match || match.index === undefined) return text;
  const raw = match[0];
  const decimals = match[1] ? match[1].length - 1 : 0;
  const target = Number(raw.replace(/[$,]/g, ""));
  const current = (target * progress).toLocaleString("en-CA", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return (
    text.slice(0, match.index) +
    (raw.startsWith("$") ? "$" : "") +
    current +
    text.slice(match.index + raw.length)
  );
}

// A chip springing out of the screen near the action, its number counting up.
export const Callout = ({
  text,
  at,
  popAt,
}: {
  readonly text: string;
  readonly at: Point;
  readonly popAt: number;
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [popAt, popAt + 14], [0, 1], {
    ...CLAMP,
    easing: SMOOTH,
  });
  return (
    <div
      style={{
        position: "absolute",
        left: at.x,
        top: at.y,
        padding: "14px 26px",
        borderRadius: 999,
        background: `linear-gradient(135deg, ${COLORS.accent}, #FF8A3D)`,
        color: COLORS.night,
        fontFamily,
        fontWeight: 800,
        fontSize: 34,
        whiteSpace: "nowrap",
        boxShadow: `0 18px 50px ${COLORS.accent}77, 0 0 0 4px ${COLORS.night}55`,
        scale: interpolate(frame, [popAt, popAt + 12], [0, 1], {
          ...CLAMP,
          easing: BOUNCE,
        }),
        translate: interpolate(
          frame,
          [popAt, popAt + 12],
          ["0px 30px", "0px 0px"],
          { ...CLAMP, easing: BOUNCE },
        ),
        transformOrigin: "left bottom",
      }}
    >
      {countUp(text, progress)}
    </div>
  );
};

// A diagonal band of light sweeping across its parent once.
export const LightSweep = ({
  start,
  duration,
}: {
  readonly start: number;
  readonly duration: number;
}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        pointerEvents: "none",
        mixBlendMode: "screen",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: "-50%",
          width: "35%",
          height: "200%",
          rotate: "20deg",
          background:
            "linear-gradient(90deg, transparent, rgba(255,255,255,0.32), transparent)",
          left: `${interpolate(frame, [start, start + duration], [-50, 130], CLAMP)}%`,
        }}
      />
    </AbsoluteFill>
  );
};

// Who is using the app in this shot; it slides in when the role changes.
export const RoleTag = ({
  role,
  animate,
  style,
}: {
  readonly role: Role;
  readonly animate: boolean;
  readonly style?: CSSProperties;
}) => {
  const frame = useCurrentFrame();
  const color = ROLE_COLORS[role];
  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "12px 24px 12px 18px",
        borderRadius: 999,
        backgroundColor: `${COLORS.night}CC`,
        border: `2px solid ${color}`,
        boxShadow: `0 0 30px ${color}66`,
        color: COLORS.text,
        fontFamily,
        fontWeight: 700,
        fontSize: 32,
        translate: animate
          ? interpolate(frame, [0, 10], ["-60px 0px", "0px 0px"], {
              ...CLAMP,
              easing: SMOOTH,
            })
          : "0px 0px",
        opacity: animate ? interpolate(frame, [0, 6], [0, 1], CLAMP) : 1,
        ...style,
      }}
    >
      <div
        style={{
          width: 16,
          height: 16,
          borderRadius: 16,
          backgroundColor: color,
          boxShadow: `0 0 14px ${color}`,
        }}
      />
      {role}
    </div>
  );
};

// A workflow's name: letters slide, scale and stagger in, then fade out.
export const KineticLabel = ({
  text,
  frames,
}: {
  readonly text: string;
  readonly frames: number;
}) => {
  const frame = useCurrentFrame();
  const words = text.split(" ");
  let letterIndex = 0;
  return (
    <div
      style={{
        position: "absolute",
        left: 80,
        bottom: 50,
        padding: "14px 34px 30px",
        borderRadius: 26,
        // A dark glass card, so the label reads over a white screen too.
        backgroundColor: `${COLORS.night}D9`,
        backdropFilter: "blur(14px)",
        boxShadow: `0 20px 60px ${COLORS.night}, inset 0 0 0 1px ${COLORS.brandLight}33`,
        fontFamily,
        fontWeight: 800,
        fontSize: 88,
        letterSpacing: -1.5,
        color: COLORS.text,
        textShadow: `0 6px 30px ${COLORS.night}, 0 0 40px ${COLORS.brand}88`,
        opacity: interpolate(frame, [frames - 5, frames], [1, 0], CLAMP),
        display: "flex",
        flexWrap: "wrap",
        columnGap: 26,
      }}
    >
      {words.map((word) => (
        <span key={word} style={{ display: "inline-flex" }}>
          {[...word].map((letter) => {
            const delay = letterIndex++ * 0.9;
            return (
              <span
                key={`${letter}-${delay}`}
                style={{
                  display: "inline-block",
                  opacity: interpolate(
                    frame,
                    [delay, delay + 5],
                    [0, 1],
                    CLAMP,
                  ),
                  translate: interpolate(
                    frame,
                    [delay, delay + 9],
                    ["0px 50px", "0px 0px"],
                    { ...CLAMP, easing: SMOOTH },
                  ),
                  scale: interpolate(frame, [delay, delay + 9], [1.6, 1], {
                    ...CLAMP,
                    easing: SMOOTH,
                  }),
                }}
              >
                {letter}
              </span>
            );
          })}
        </span>
      ))}
      <div
        style={{
          position: "absolute",
          left: 34,
          right: 34,
          bottom: 14,
          height: 7,
          borderRadius: 7,
          background: `linear-gradient(90deg, ${COLORS.accent}, ${COLORS.brand})`,
          boxShadow: `0 0 20px ${COLORS.accent}`,
          transformOrigin: "left center",
          scale: `${interpolate(frame, [4, 16], [0, 1], { ...CLAMP, easing: SMOOTH })} 1`,
        }}
      />
    </div>
  );
};

// A brief glow burst on a section change, timed to the beat.
export const Flash = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        background: `radial-gradient(circle at 50% 50%, rgba(255,255,255,0.85), ${COLORS.brand}88 40%, transparent 75%)`,
        opacity: interpolate(frame, [0, 2, 9], [0, 0.6, 0], CLAMP),
      }}
    />
  );
};
