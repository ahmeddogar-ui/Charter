import { Composition, type CalculateMetadataFunction } from "remotion";
import { GIF_PLAN, planFrames, TRAILER_PLAN } from "./plan";
import { loadShotIndex } from "./shots";
import { Trailer, TrailerGif, type TrailerProps } from "./Trailer";

const withShots =
  (frames: number): CalculateMetadataFunction<TrailerProps> =>
  async ({ props }) => ({
    durationInFrames: frames,
    props: { ...props, shots: await loadShotIndex() },
  });

export const RemotionRoot = () => (
  <>
    <Composition
      id="Trailer"
      component={Trailer}
      durationInFrames={planFrames(TRAILER_PLAN)}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ energy: "high", music: "", shots: {} }}
      calculateMetadata={withShots(planFrames(TRAILER_PLAN))}
    />
    <Composition
      id="TrailerCalm"
      component={Trailer}
      durationInFrames={planFrames(TRAILER_PLAN)}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ energy: "calm", music: "", shots: {} }}
      calculateMetadata={withShots(planFrames(TRAILER_PLAN))}
    />
    <Composition
      id="TrailerGif"
      component={TrailerGif}
      durationInFrames={planFrames(GIF_PLAN)}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ energy: "high", music: "", shots: {} }}
      calculateMetadata={withShots(planFrames(GIF_PLAN))}
    />
  </>
);
