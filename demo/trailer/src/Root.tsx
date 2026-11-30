import { Composition, type CalculateMetadataFunction } from "remotion";
import { EMPTY_RECORDING, loadRecording } from "./clips";
import { CROSSFADE_FRAMES, FPS } from "./theme";
import { Trailer, TrailerGif, type TrailerProps } from "./Trailer";

// Each total is the scenes' lengths less one crossfade between each pair.
const TRAILER_FRAMES =
  (2.5 + 4.5 + 4 + 3.5 + 4.5 + 4.5 + 3 + 3 + 3 + 3 + 3.5 + 3) * FPS -
  11 * CROSSFADE_FRAMES;
const GIF_FRAMES = (4 + 4 + 3) * FPS - 2 * CROSSFADE_FRAMES;

const withRecording: CalculateMetadataFunction<TrailerProps> = async ({
  props,
}) => ({
  props: { ...props, recording: await loadRecording() },
});

export const RemotionRoot = () => (
  <>
    <Composition
      id="Trailer"
      component={Trailer}
      durationInFrames={TRAILER_FRAMES}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ music: "", recording: EMPTY_RECORDING }}
      calculateMetadata={withRecording}
    />
    <Composition
      id="TrailerGif"
      component={TrailerGif}
      durationInFrames={GIF_FRAMES}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ music: "", recording: EMPTY_RECORDING }}
      calculateMetadata={withRecording}
    />
  </>
);
