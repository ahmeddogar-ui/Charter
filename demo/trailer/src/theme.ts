import { loadFont } from "@remotion/google-fonts/Inter";

export const { fontFamily } = loadFont("normal", {
  weights: ["400", "600"],
  subsets: ["latin"],
});

// One solid background; the app's brand blue is the only accent.
export const COLORS = {
  background: "#0B0B0F",
  text: "#F5F5F7",
  secondary: "#8E8E93",
  brand: "#465FFF",
};

export const FPS = 30;
// Every scene fades into the next over half a second.
export const CROSSFADE_FRAMES = 15;

export type Role = "Club lead" | "Admin" | "Finance";
