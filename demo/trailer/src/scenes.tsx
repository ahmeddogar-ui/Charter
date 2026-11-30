import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { cursorAt, frameAt, stillImage, type Clip } from "./clips";
import { COLORS, fontFamily, type Role } from "./theme";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const GENTLE = Easing.bezier(0.42, 0, 0.58, 1);
const PANEL_WIDTH = 1460;
const PANEL_TOP = 128;
const PANEL_LEFT = (1920 - PANEL_WIDTH) / 2;
// The clip's last frame holds this long before the scene fades out.
const HOLD_SECONDS = 0.6;

const Mark = ({ height }: { readonly height: number }) => (
  <Img
    src={staticFile("charter-mark.svg")}
    style={{ height, width: (height * 32) / 26 }}
  />
);

/** A line that fades in and out gently over its scene. */
const useFade = (frames: number) => {
  const frame = useCurrentFrame();
  return interpolate(frame, [6, 18, frames - 12, frames], [0, 1, 1, 0], CLAMP);
};

const Caption = ({
  title,
  subtitle,
  frames,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly frames: number;
}) => (
  <div
    style={{
      position: "absolute",
      left: PANEL_LEFT,
      top: 26,
      fontFamily,
      opacity: useFade(frames),
    }}
  >
    <div
      style={{
        fontSize: 40,
        fontWeight: 600,
        color: COLORS.text,
        letterSpacing: -0.4,
      }}
    >
      {title}
    </div>
    {subtitle && (
      <div
        style={{
          fontSize: 26,
          fontWeight: 400,
          color: COLORS.secondary,
          marginTop: 4,
        }}
      >
        {subtitle}
      </div>
    )}
  </div>
);

const RoleLabel = ({ role }: { readonly role: Role }) => (
  <div
    style={{
      position: "absolute",
      right: PANEL_LEFT,
      top: PANEL_TOP - 44,
      display: "flex",
      alignItems: "center",
      gap: 10,
      fontFamily,
      fontSize: 24,
      color: COLORS.secondary,
    }}
  >
    <div
      style={{
        width: 9,
        height: 9,
        borderRadius: 9,
        backgroundColor: COLORS.brand,
      }}
    />
    {role}
  </div>
);

const panelStyle = {
  position: "absolute",
  borderRadius: 16,
  overflow: "hidden",
  backgroundColor: "white",
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.45)",
} as const;

export type Zoom = { scale: number; x: number; y: number };

/** A recorded interaction: the screencast, its cursor, and at most one slow zoom. */
export const ClipScene = ({
  seconds,
  name,
  clip,
  title,
  subtitle,
  role,
  zoom,
}: {
  // The scene's length: inside a TransitionSeries, useVideoConfig() gives the
  // whole video's.
  readonly seconds: number;
  readonly name: string;
  readonly clip: Clip;
  readonly title: string;
  readonly subtitle: string;
  readonly role: Role;
  readonly zoom?: Zoom;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const durationInFrames = seconds * fps;
  const playable = seconds - HOLD_SECONDS;
  const speed = Math.max(1, (clip.end - clip.start) / playable);
  const time = clip.start + (frame / fps) * speed;
  const scale = PANEL_WIDTH / clip.viewport.width;
  const cursor = cursorAt(clip, time);
  const zoomProgress = zoom
    ? interpolate(frame, [0.4 * fps, 2.9 * fps], [0, 1], {
        ...CLAMP,
        easing: GENTLE,
      })
    : 0;
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <Caption title={title} subtitle={subtitle} frames={durationInFrames} />
      <RoleLabel role={role} />
      <div
        style={{
          ...panelStyle,
          left: PANEL_LEFT,
          top: PANEL_TOP,
          width: PANEL_WIDTH,
          height: clip.viewport.height * scale,
        }}
      >
        <div
          style={{
            width: clip.viewport.width,
            height: clip.viewport.height,
            transformOrigin: "0 0",
            scale: String(scale),
          }}
        >
          <div
            style={{
              position: "relative",
              width: clip.viewport.width,
              height: clip.viewport.height,
              transformOrigin: zoom
                ? `${zoom.x * clip.viewport.width}px ${zoom.y * clip.viewport.height}px`
                : "0 0",
              scale: String(1 + ((zoom?.scale ?? 1) - 1) * zoomProgress),
            }}
          >
            <Img
              src={frameAt(name, clip, time)}
              style={{
                width: clip.viewport.width,
                height: clip.viewport.height,
              }}
            />
            <svg
              width="22"
              height="30"
              viewBox="0 0 22 30"
              style={{
                position: "absolute",
                left: cursor.x - 2,
                top: cursor.y - 2,
              }}
            >
              <path
                d="M2 2v22.5l5.6-5.4 3.6 8.6 3.8-1.6-3.6-8.4h7.8z"
                fill="#111"
                stroke="white"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export type Tile = {
  still: string;
  label: string;
  crop: { x: number; y: number; width: number };
};

const TILE_WIDTH = 580;
const TILE_HEIGHT = 400;
const TILE_GAP = 40;

/** Three more screens side by side, each cropped to what it shows. */
export const ClosingRow = ({
  seconds,
  tiles,
  title,
}: {
  readonly seconds: number;
  readonly tiles: Tile[];
  readonly title: string;
}) => {
  const { fps } = useVideoConfig();
  const durationInFrames = seconds * fps;
  const rowLeft =
    (1920 - (tiles.length * TILE_WIDTH + (tiles.length - 1) * TILE_GAP)) / 2;
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background, fontFamily }}>
      <div
        style={{
          position: "absolute",
          left: rowLeft,
          top: 180,
          opacity: useFade(durationInFrames),
          fontSize: 40,
          fontWeight: 600,
          color: COLORS.text,
        }}
      >
        {title}
      </div>
      {tiles.map(({ still, label, crop }, index) => {
        const scale = TILE_WIDTH / crop.width;
        return (
          <div
            key={still}
            style={{
              position: "absolute",
              left: rowLeft + index * (TILE_WIDTH + TILE_GAP),
              top: 290,
            }}
          >
            <div
              style={{
                ...panelStyle,
                position: "relative",
                width: TILE_WIDTH,
                height: TILE_HEIGHT,
              }}
            >
              <Img
                src={stillImage(still)}
                style={{
                  position: "absolute",
                  width: 1440 * scale,
                  left: -crop.x * scale,
                  top: -crop.y * scale,
                }}
              />
            </div>
            <div
              style={{ marginTop: 20, fontSize: 28, color: COLORS.secondary }}
            >
              {label}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** The title and end cards: the mark, the name, and one or two lines under it. */
export const Card = ({
  line,
  note,
}: {
  readonly line: string;
  readonly note?: string;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rise = interpolate(frame, [0, 0.8 * fps], [12, 0], {
    ...CLAMP,
    easing: GENTLE,
  });
  const opacity = interpolate(frame, [0, 0.6 * fps], [0, 1], CLAMP);
  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.background,
        justifyContent: "center",
        alignItems: "center",
        fontFamily,
        opacity,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 28,
          translate: `0px ${rise}px`,
        }}
      >
        <Mark height={96} />
        <div
          style={{
            fontSize: 120,
            fontWeight: 600,
            letterSpacing: -3,
            color: COLORS.text,
          }}
        >
          Charter
        </div>
      </div>
      <div
        style={{
          marginTop: 28,
          fontSize: 40,
          color: COLORS.secondary,
          translate: `0px ${rise}px`,
        }}
      >
        {line}
      </div>
      {note && (
        <div style={{ marginTop: 40, fontSize: 28, color: COLORS.secondary }}>
          {note}
        </div>
      )}
    </AbsoluteFill>
  );
};
