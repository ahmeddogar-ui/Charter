import { Easing, Img, interpolate, useCurrentFrame } from "remotion";
import { Callout, Cursor, FocusGlow, LightSweep, type Point } from "./effects";
import { shotImage, type Box, type ShotRecord } from "./shots";
import { COLORS, type EnergySettings } from "./theme";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
// How much of the panel's width the focused element grows to fill.
const FOCUS_FILL = 0.62;
const MIN_ZOOM = 1.08;

// The camera inside a panel: zoom about the focus, and pan it towards the
// centre as far as the screen's edges allow, so no edge ever shows.
function camera(
  record: ShotRecord,
  width: number,
  height: number,
  maxZoom: number,
) {
  const scale = width / record.viewport.width;
  const focus = record.focus ?? {
    x: 0,
    y: 0,
    width: record.viewport.width,
    height: record.viewport.height,
  };
  const origin = {
    x: (focus.x + focus.width / 2) * scale,
    y: (focus.y + focus.height / 2) * scale,
  };
  const zoom = Math.min(
    maxZoom,
    Math.max(MIN_ZOOM, (width * FOCUS_FILL) / (focus.width * scale)),
  );
  const pan = (desired: number, center: number, size: number) =>
    Math.min(
      center * (zoom - 1),
      Math.max(-(size - center) * (zoom - 1), desired),
    );
  const translate = {
    x: pan(width / 2 - origin.x, origin.x, width),
    y: pan(height / 2 - origin.y, origin.y, height),
  };
  return { scale, origin, zoom, translate };
}

/** A screen of the app as a panel, its camera easing onto the focus. */
export const ScreenPanel = ({
  record,
  frames,
  width,
  energy,
  showCursor,
  showCallout,
}: {
  readonly record: ShotRecord;
  readonly frames: number;
  readonly width: number;
  readonly energy: EnergySettings;
  readonly showCursor: boolean;
  readonly showCallout: boolean;
}) => {
  const frame = useCurrentFrame();
  const height = (width * record.viewport.height) / record.viewport.width;
  const cam = camera(record, width, height, energy.maxZoom);
  const progress = interpolate(frame, [0, frames * 0.75], [0, 1], {
    ...CLAMP,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const zoom = 1 + (cam.zoom - 1) * progress;
  const shift = {
    x: cam.translate.x * progress,
    y: cam.translate.y * progress,
  };
  // Where a point of the screen lands in the panel once the camera has moved.
  const place = (x: number, y: number): Point => ({
    x: cam.origin.x + (x * cam.scale - cam.origin.x) * zoom + shift.x,
    y: cam.origin.y + (y * cam.scale - cam.origin.y) * zoom + shift.y,
  });
  const placeBox = (box: Box) => {
    const topLeft = place(box.x, box.y);
    const bottomRight = place(box.x + box.width, box.y + box.height);
    const pad = 10;
    return {
      left: topLeft.x - pad,
      top: topLeft.y - pad,
      width: bottomRight.x - topLeft.x + 2 * pad,
      height: bottomRight.y - topLeft.y + 2 * pad,
    };
  };

  const clickAt = Math.round(frames * 0.8);
  const click = record.click
    ? place(
        record.click.x + record.click.width / 2,
        record.click.y + record.click.height / 2,
      )
    : null;
  const focusBox = record.focus ? placeBox(record.focus) : null;
  const calloutAt = focusBox
    ? {
        x: Math.min(
          width - 420,
          Math.max(30, focusBox.left + focusBox.width - 120),
        ),
        y: Math.max(30, focusBox.top - 80),
      }
    : { x: width - 420, y: 40 };

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        borderRadius: 22,
        overflow: "hidden",
        backgroundColor: "white",
        boxShadow: `0 50px 140px ${COLORS.night}, 0 0 0 1px ${COLORS.brandLight}55, 0 0 80px ${COLORS.brand}55`,
      }}
    >
      <Img
        src={shotImage(record.name)}
        style={{
          position: "absolute",
          width,
          height,
          transformOrigin: `${cam.origin.x}px ${cam.origin.y}px`,
          scale: zoom,
          translate: `${shift.x}px ${shift.y}px`,
        }}
      />
      {focusBox && (
        <FocusGlow box={focusBox} appearAt={Math.round(frames * 0.3)} />
      )}
      {energy.sweep && (
        <LightSweep start={2} duration={Math.max(12, frames - 4)} />
      )}
      {showCallout && record.callout && (
        <Callout
          text={record.callout}
          at={calloutAt}
          popAt={Math.round(frames * 0.3)}
        />
      )}
      {showCursor && click && (
        <Cursor
          from={{ x: click.x + 170, y: click.y + 130 }}
          to={click}
          moveFrom={Math.round(frames * 0.35)}
          clickAt={clickAt}
        />
      )}
    </div>
  );
};
