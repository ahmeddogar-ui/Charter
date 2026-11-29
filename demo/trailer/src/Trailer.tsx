import { Audio } from "@remotion/media";
import { AbsoluteFill, Sequence, staticFile } from "remotion";
import { Backdrop, BackPanels, Vignette } from "./Background";
import { Flash, KineticLabel } from "./effects";
import {
  GIF_PLAN,
  timeScenes,
  timeSections,
  TRAILER_PLAN,
  type Section,
  type TimedScene,
} from "./plan";
import {
  EndScene,
  GridScene,
  ShotScene,
  SplitScene,
  TitleScene,
} from "./scenes";
import { requireShot, type ShotIndex } from "./shots";
import { ENERGY, type Energy } from "./theme";

const FLASH_FRAMES = 10;

export type TrailerProps = {
  readonly energy: Energy;
  // A file in public/, e.g. "music.mp3"; empty for no music.
  readonly music: string;
  readonly shots: ShotIndex;
};

const SceneView = ({
  timed,
  shots,
  energy,
}: {
  readonly timed: TimedScene;
  readonly shots: ShotIndex;
  readonly energy: Energy;
}) => {
  const settings = ENERGY[energy];
  const { scene } = timed;
  switch (scene.kind) {
    case "title":
      return <TitleScene energy={settings} />;
    case "shot":
      return (
        <ShotScene
          record={requireShot(shots, scene.shot)}
          role={scene.role}
          roleChanged={timed.previousRole !== scene.role}
          frames={scene.frames}
          energy={settings}
          whipIn={timed.isSectionStart}
          whipOut={timed.isSectionEnd}
        />
      );
    case "split":
      return (
        <SplitScene
          left={requireShot(shots, scene.left)}
          right={requireShot(shots, scene.right)}
          frames={scene.frames}
          energy={settings}
        />
      );
    case "grid":
      return <GridScene shots={shots} energy={settings} />;
    case "end":
      return <EndScene />;
  }
};

// The scenes and section labels are generated from the storyboard in plan.ts
// and the captured shots, so they are edited there rather than in Studio.
const Timeline = ({
  plan,
  energy,
  music,
  shots,
}: TrailerProps & { readonly plan: Section[] }) => {
  const settings = ENERGY[energy];
  return (
    <AbsoluteFill>
      <Backdrop energy={settings} />
      <BackPanels energy={settings} />
      {/* Under the scenes: over them it greyed the white screens at the edges. */}
      <Vignette />
      {timeScenes(plan).map((timed) => (
        <Sequence
          key={timed.from}
          name={timed.scene.kind}
          from={timed.from}
          durationInFrames={timed.scene.frames}
        >
          <SceneView timed={timed} shots={shots} energy={energy} />
        </Sequence>
      ))}
      {timeSections(plan).map(({ section, from, frames }) => (
        <Sequence
          key={`section-${from}`}
          name={section.label ?? "section"}
          from={from}
          durationInFrames={frames}
        >
          {section.label && (
            <KineticLabel text={section.label} frames={frames} />
          )}
          {settings.flash && from > 0 && (
            <Sequence durationInFrames={FLASH_FRAMES}>
              <Flash />
            </Sequence>
          )}
        </Sequence>
      ))}
      {music && <Audio src={staticFile(music)} />}
    </AbsoluteFill>
  );
};

export const Trailer = (props: TrailerProps) => (
  <Timeline plan={TRAILER_PLAN} {...props} />
);

export const TrailerGif = (props: TrailerProps) => (
  <Timeline plan={GIF_PLAN} {...props} />
);
