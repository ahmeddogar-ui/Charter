import { Audio } from "@remotion/media";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { staticFile } from "remotion";
import { requireClip, type Recording } from "./clips";
import { Card, ClipScene, ClosingRow } from "./scenes";
import { CROSSFADE_FRAMES, FPS } from "./theme";

export type TrailerProps = {
  // A file in public/, e.g. "music.mp3"; empty for no music.
  readonly music: string;
  readonly recording: Recording;
};

const crossfade = (
  <TransitionSeries.Transition
    presentation={fade()}
    timing={linearTiming({ durationInFrames: CROSSFADE_FRAMES })}
  />
);

// The scenes are written out here; their screens come from the recorded clips.
export const Trailer = ({ music, recording }: TrailerProps) => {
  const clip = (name: string) => requireClip(recording, name);
  return (
    <>
      <TransitionSeries>
        <TransitionSeries.Sequence name="Title" durationInFrames={2.5 * FPS}>
          <Card line="Club operations for student unions" />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Register a club"
          durationInFrames={4.5 * FPS}
        >
          <ClipScene
            seconds={4.5}
            name="register"
            clip={clip("register")}
            role="Club lead"
            title="Register a club"
            subtitle="Leads fill in the details and save a draft."
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Review and approve"
          durationInFrames={4 * FPS}
        >
          <ClipScene
            seconds={4}
            name="review"
            clip={clip("review")}
            role="Admin"
            title="Review and approve"
            subtitle="Admins check each requirement, then approve the club."
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Discuss with admins"
          durationInFrames={3.5 * FPS}
        >
          <ClipScene
            seconds={3.5}
            name="discuss"
            clip={clip("discuss")}
            role="Club lead"
            title="Discuss with admins"
            subtitle="Questions and answers stay on the club's page."
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Book a room"
          durationInFrames={4.5 * FPS}
        >
          <ClipScene
            seconds={4.5}
            name="book"
            clip={clip("book")}
            role="Club lead"
            title="Book a room"
            subtitle="The day's bookings show before you pick a time."
            zoom={{ scale: 1.12, x: 0.55, y: 0.45 }}
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Request funding"
          durationInFrames={4.5 * FPS}
        >
          <ClipScene
            seconds={4.5}
            name="funding"
            clip={clip("funding")}
            role="Club lead"
            title="Request funding"
            subtitle="Line items add up as you type."
            zoom={{ scale: 1.12, x: 0.5, y: 0.5 }}
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Two-step approval: admin"
          durationInFrames={3 * FPS}
        >
          <ClipScene
            seconds={3}
            name="admin-approve"
            clip={clip("admin-approve")}
            role="Admin"
            title="Two-step approval"
            subtitle="The admin approves first."
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Two-step approval: finance"
          durationInFrames={3 * FPS}
        >
          <ClipScene
            seconds={3}
            name="finance-approve"
            clip={clip("finance-approve")}
            role="Finance"
            title="Two-step approval"
            subtitle="Then finance gives the final approval."
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Oversight: clubs"
          durationInFrames={3 * FPS}
        >
          <ClipScene
            seconds={3}
            name="clubs"
            clip={clip("clubs")}
            role="Admin"
            title="Oversight"
            subtitle="Every club, by status."
            zoom={{ scale: 1.08, x: 0.6, y: 0.3 }}
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="Oversight: activity"
          durationInFrames={3 * FPS}
        >
          <ClipScene
            seconds={3}
            name="activity"
            clip={clip("activity")}
            role="Admin"
            title="Oversight"
            subtitle="Every action, filterable by club, person or date."
            zoom={{ scale: 1.1, x: 0.4, y: 0.35 }}
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence
          name="And the rest"
          durationInFrames={3.5 * FPS}
        >
          <ClosingRow
            seconds={3.5}
            title="And everything around it"
            tiles={[
              {
                still: "users",
                label: "Users and roles",
                crop: { x: 290, y: 60, width: 780 },
              },
              {
                still: "export",
                label: "CSV export",
                crop: { x: 660, y: 0, width: 780 },
              },
              {
                still: "dark-mode",
                label: "Dark mode",
                crop: { x: 290, y: 60, width: 780 },
              },
            ]}
          />
        </TransitionSeries.Sequence>
        {crossfade}
        <TransitionSeries.Sequence name="End" durationInFrames={3 * FPS}>
          <Card
            line="Every club, request and approval in one place"
            note="Live demo: link coming soon"
          />
        </TransitionSeries.Sequence>
      </TransitionSeries>
      {music && <Audio src={staticFile(music)} />}
    </>
  );
};

// The README's GIF: registering a club, booking a room, and the funding
// request's final approval, so it ends on the result.
export const TrailerGif = ({ recording }: TrailerProps) => {
  const clip = (name: string) => requireClip(recording, name);
  return (
    <TransitionSeries>
      <TransitionSeries.Sequence
        name="Register a club"
        durationInFrames={4 * FPS}
      >
        <ClipScene
          seconds={4}
          name="register"
          clip={clip("register")}
          role="Club lead"
          title="Register a club"
          subtitle="Leads fill in the details and save a draft."
        />
      </TransitionSeries.Sequence>
      {crossfade}
      <TransitionSeries.Sequence name="Book a room" durationInFrames={4 * FPS}>
        <ClipScene
          seconds={4}
          name="book"
          clip={clip("book")}
          role="Club lead"
          title="Book a room"
          subtitle="The day's bookings show before you pick a time."
          zoom={{ scale: 1.12, x: 0.55, y: 0.45 }}
        />
      </TransitionSeries.Sequence>
      {crossfade}
      <TransitionSeries.Sequence
        name="Two-step approval"
        durationInFrames={3 * FPS}
      >
        <ClipScene
          seconds={3}
          name="finance-approve"
          clip={clip("finance-approve")}
          role="Finance"
          title="Two-step approval"
          subtitle="After the admin, finance gives the final approval."
        />
      </TransitionSeries.Sequence>
    </TransitionSeries>
  );
};
