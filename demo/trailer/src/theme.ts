import { loadFont } from "@remotion/google-fonts/Outfit";

// The app's font and brand colour (frontend/src/index.css), plus one warm
// accent for glows and callouts.
export const { fontFamily } = loadFont("normal", {
  weights: ["400", "600", "700", "800"],
  subsets: ["latin"],
});

export const COLORS = {
  brand: "#465FFF",
  brandLight: "#8B9BFF",
  night: "#05061A",
  deep: "#161950",
  accent: "#FFB020",
  text: "#F2F4FF",
  muted: "#A9B0D6",
};

// 120 BPM at 30 fps: one beat is 15 frames. Every scene is a whole number of
// beats, so every cut lands on the beat.
export const BEAT = 15;

export type Energy = "high" | "calm";

// The calm cut keeps the shots and timing and tones the motion down.
export const ENERGY = {
  high: {
    whip: true,
    flash: true,
    sweep: true,
    particles: 70,
    backPanelBlur: 7,
    backPanelOpacity: 0.42,
    tilt: 7,
    punch: 0.05,
    maxZoom: 1.85,
  },
  calm: {
    whip: false,
    flash: false,
    sweep: false,
    particles: 26,
    backPanelBlur: 10,
    backPanelOpacity: 0.25,
    tilt: 3,
    punch: 0.015,
    maxZoom: 1.45,
  },
} as const;

export type EnergySettings = (typeof ENERGY)[Energy];

export const ROLE_COLORS = {
  "Club lead": COLORS.brand,
  Admin: "#12B76A",
  Finance: COLORS.accent,
} as const;

export type Role = keyof typeof ROLE_COLORS;
