import {
  AbsoluteFill,
  Img,
  interpolate,
  random,
  useCurrentFrame,
} from "remotion";
import { BACK_PANELS } from "./plan";
import { shotImage } from "./shots";
import { COLORS, type EnergySettings } from "./theme";

const GRID_CELL = 80;

// A dark field with a slowly moving gradient, a faint grid and drifting dots.
export const Backdrop = ({ energy }: { readonly energy: EnergySettings }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.night, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 55% 60% at ${interpolate(Math.sin(frame / 90), [-1, 1], [20, 45])}% ${interpolate(Math.cos(frame / 110), [-1, 1], [25, 55])}%, ${COLORS.brand}55, transparent 70%), radial-gradient(ellipse 45% 50% at ${interpolate(Math.cos(frame / 80), [-1, 1], [60, 85])}% ${interpolate(Math.sin(frame / 100), [-1, 1], [50, 80])}%, ${COLORS.accent}26, transparent 70%), linear-gradient(160deg, ${COLORS.deep} 0%, ${COLORS.night} 65%)`,
        }}
      />
      <AbsoluteFill
        style={{
          opacity: 0.07,
          backgroundImage: `linear-gradient(${COLORS.text} 1px, transparent 1px), linear-gradient(90deg, ${COLORS.text} 1px, transparent 1px)`,
          backgroundSize: `${GRID_CELL}px ${GRID_CELL}px`,
          backgroundPosition: `${(frame * 0.4) % GRID_CELL}px ${(frame * 0.8) % GRID_CELL}px`,
        }}
      />
      {Array.from({ length: energy.particles }, (_, index) => (
        <Particle key={index} index={index} />
      ))}
    </AbsoluteFill>
  );
};

const Particle = ({ index }: { readonly index: number }) => {
  const frame = useCurrentFrame();
  const size = 2 + random(`size-${index}`) * 4;
  const startX = random(`x-${index}`) * 1920;
  const startY = random(`y-${index}`) * 1080;
  const speed = 0.3 + random(`speed-${index}`) * 0.9;
  const y = (((startY - frame * speed) % 1080) + 1080) % 1080;
  return (
    <div
      style={{
        position: "absolute",
        left: startX + Math.sin(frame / 30 + index) * 12,
        top: y,
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: index % 4 === 0 ? COLORS.accent : COLORS.brandLight,
        opacity: 0.2 + random(`opacity-${index}`) * 0.45,
        boxShadow: `0 0 ${size * 3}px ${index % 4 === 0 ? COLORS.accent : COLORS.brand}`,
      }}
    />
  );
};

// Screens of the product floating at different depths behind each shot,
// blurred and drifting, so the frame is always full of product.
const BACK_PANEL_PLACES = [
  { x: -260, y: 90, width: 900, rotateY: 28, drift: 0.35 },
  { x: 1260, y: 40, width: 860, rotateY: -30, drift: 0.5 },
  { x: 1180, y: 640, width: 760, rotateY: -24, drift: 0.25 },
  { x: -180, y: 650, width: 720, rotateY: 22, drift: 0.45 },
];

export const BackPanels = ({ energy }: { readonly energy: EnergySettings }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ perspective: 1800 }}>
      {BACK_PANELS.map((shot, index) => {
        const place = BACK_PANEL_PLACES[index];
        return (
          <div
            key={shot}
            style={{
              position: "absolute",
              left: place.x + Math.sin(frame / 70 + index) * 30 * place.drift,
              top: place.y + frame * place.drift * -0.25,
              width: place.width,
              aspectRatio: "16 / 10",
              rotate: `y ${place.rotateY + Math.sin(frame / 90 + index) * 3}deg`,
              borderRadius: 18,
              overflow: "hidden",
              opacity: energy.backPanelOpacity,
              filter: `blur(${energy.backPanelBlur}px)`,
              boxShadow: `0 40px 120px ${COLORS.night}`,
            }}
          >
            <Img
              src={shotImage(shot)}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export const Vignette = () => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background: `radial-gradient(ellipse 75% 70% at 50% 50%, transparent 55%, ${COLORS.night}DD 100%)`,
    }}
  />
);
