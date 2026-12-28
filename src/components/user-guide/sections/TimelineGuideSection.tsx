import { GuideCallout } from '../GuideCallout';
import { GuideList } from '../GuideList';
import { GuideStepList } from '../GuideStepList';
import { UserGuideSection } from '../UserGuideSection';

export function TimelineGuideSection() {
  return (
    <UserGuideSection
      id="guide-timeline"
      title="Timeline"
      summary="Review sequences, edit clips, mix audio, generate clip variants, approve retakes, and export the active edit."
    >
      <GuideList
        items={[
          <span>
            The Timeline sits under the playback preview in the Stage view of the Generate tab
            (the Studio mode shows its own composition preview instead). Use the playback surface
            to review the active sequence, play range, and loop state before you export.
          </span>,
          <span>
            The Clip Inspector handles timing edits, transitions, track moves, retake ranges, and
            AI clip actions for clips that have a generation binding. Split and duplicate sit in
            the tool row under the lanes, and the Tracks and Inspector buttons there show or
            hide each pane.
          </span>,
          <span>
            AI-bound clips can use <strong>Regenerate In Place</strong>,{' '}
            <strong>Create Variant</strong>, and <strong>Extend Shot</strong> directly from the
            inspector.
          </span>,
        ]}
      />

      <GuideStepList
        steps={[
          {
            title: 'Open or create a sequence',
            description:
              'Use Build Timeline in Story to create or reuse the project sequence automatically. In Clips mode, pick media in the Tracks pane and choose Add clip to place it at the end of the sequence on the selected track, or double-click a track lane to place it at that point.',
          },
          {
            title: 'Navigate with the keyboard and transport',
            description:
              'Space plays or pauses. A button or other control you reached with Tab keeps Space, which then presses it; after you click a clip, a track header or the time ruler, Space still plays. Home and End jump to the start and end of the play range (or the sequence). Left and Right seek 250 ms; hold Shift to seek 1 second. The transport buttons are Start, Back, Play, Stop, Next, and End; Back and Next step one frame. Loop and speed (0.5, 1, or 2 times) are set in the Storyboard mode bar and apply to all timeline playback.',
          },
          {
            title: 'Set an in/out range',
            description:
              'In the Range group of the tool row under the lanes, In and Out start and end the play range at the playhead, scoping playback and export to it. Clear removes the range. These are buttons; they have no keyboard shortcut.',
          },
          {
            title: 'Edit clips with the Clip Inspector',
            description:
              'Select a clip to load it in the Clip Inspector. Edit its label, track, start, and duration, trim the start or end to the playhead, move it a frame Earlier or Later, and set in and out transitions. With a clip selected on an unlocked track, S splits it at the playhead, Ctrl/Cmd+D duplicates it, Alt+Left or Alt+Right nudges it one frame, and Delete or Backspace deletes it after a confirmation. Split, Duplicate, and Delete are also in the tool row.',
          },
          {
            title: 'Add and balance audio layers',
            description:
              'Put audio clips on an audio track. Set gain (0 to 200 percent), fade in, and fade out in milliseconds on the selected audio clip, and trim its start to the playhead to begin partway into the file. The mix plays during preview and is rendered into the export.',
          },
          {
            title: 'Export when ready',
            description:
              'Use Export MP4 in the tool row; it is enabled once the sequence has a clip. The dialog summarizes the scope, range, and frame size before encoding. A clip whose media is missing, or a transition with no adjacent clip to blend with, stops the export with a message naming the problem. A successful export offers Open MP4 and Show In Folder; Show In Folder works for files saved in your managed output folder or in Desktop, Documents, Downloads, Pictures, or Videos.',
          },
        ]}
      />

      <GuideCallout title="Tracks And Frame Rate" tone="info">
        <GuideList
          items={[
            <span>
              Add track in the Tracks pane creates a new track of the same type (video, audio, or
              image) as the media picked there. Click a track header, or focus it and press Enter or Space,
              to select the track. Header buttons mute
              video and audio tracks, solo audio tracks, and hide or lock any track. Muting a video
              track takes its picture out of preview and export, the same as Hide. A track you no
              longer need can be deleted once it is unlocked; its clips go with it after you
              confirm.
            </span>,
            <span>
              The sequence frame rate (FPS) can be edited. The timecode readout and the one-frame
              Alt+Left and Alt+Right nudges follow the sequence FPS.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Storyboard And Animation Modes" tone="info">
        <GuideList
          items={[
            <span>
              The mode switch in the timeline header picks <strong>Storyboard</strong>,{' '}
              <strong>Animation</strong>, or <strong>Clips</strong>. Clips is the clip timeline
              with tracks and the Clip Inspector described above.
            </span>,
            <span>
              <strong>Storyboard</strong> plays the project&apos;s scenes in order as a strip. Its
              bar has Back and Next (one scene), Play, Stop, Loop, a speed control, and a scene
              counter. Scenes that hold camera moves are badged CAM.
            </span>,
            <span>
              <strong>Onion skin</strong> (the Onion button in the timeline header, shown in
              Storyboard mode) ghosts neighbouring frames over the current one. Set how many Frames
              (1 to 5), their Opacity, and the direction: Both, Previous, or Next.
            </span>,
            <span>
              <strong>Animation</strong> lists the Canvas tab&apos;s edit layers as tracks. Add
              keyframe keys the selected layer at the playhead; each keyframe has an interpolation
              (Linear, Ease In, Ease Out, or Ease In Out) and an easing strength, and can be
              deleted. Layer keyframes are not saved yet and are cleared when the app restarts, and
              they are not yet applied to playback or MP4 export.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Retake Workflow" tone="accent">
        <GuideStepList
          steps={[
            {
              title: 'Mark the retake range',
              description:
                'Retakes work on video clips. Select the clip and choose Retake in the tool row, then move the playhead and use In and Out to mark the range, Create to add it, and Done to leave retake marking. The range appears in the inspector, where you can fine-tune its Retake In and Retake Out times or remove it with Clear Range.',
            },
            {
              title: 'Generate a candidate take',
              description:
                'In the inspector, select the range and use Generate Retake. It needs a clip generated as video from the main panel (a video generation binding). The original clip stays intact while the new take generates through the active video route. A range can be at most 10 seconds long, and a take is generated in whole seconds.',
            },
            {
              title: 'Compare candidates',
              description:
                'Candidate takes are listed under the range in the inspector. Select one to open Retake Compare over the playback preview, which shows the Current Editorial beside the Candidate Take and has its own Accept, Reject, and Revert To Original. Preview Range sets the play range to the retake range, replacing any range you had, and moves the playhead to its start. Several takes can stack on one range; keep generating until one feels right.',
            },
            {
              title: 'Accept, reject, or revert',
              description:
                'Accept makes a take the editorial version for playback and export. Reject marks a take as rejected. Revert, available once a take is accepted, returns the range to the original clip and keeps the takes as candidates. Delete removes a take after you confirm; it is unavailable for the accepted take and for a take still generating.',
            },
          ]}
        />
      </GuideCallout>

      <GuideCallout title="AI Clip Actions" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Regenerate In Place</strong> re-runs the clip&apos;s generation to refresh it
              without changing its place on the timeline.
            </span>,
            <span>
              <strong>Create Variant</strong> runs a new job from the same binding and places the
              result as a new clip right after the source clip, so you get options without losing
              the current take.
            </span>,
            <span>
              <strong>Extend Shot</strong> generates more footage for a motion clip and places it
              as a new clip right after the source clip. It is only available for clips whose
              binding is a video generation.
            </span>,
            <span>
              All three actions need a generation binding (the clip was generated from the main
              panel). Clips without one show a prompt to generate from the main panel first.
            </span>,
            <span>
              On the Local route, a clip made from a Start Frame cannot be run again from the
              inspector, because the frame is not saved with it. Set the Start Frame again in
              Generate to make a new variant.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Audio Mixing" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Gain</strong> runs from 0 to 200 percent. Anything past 100 amplifies the
              export, so watch peaks if you mix loud sources; the preview plays it no louder than
              100 percent.
            </span>,
            <span>
              <strong>Fade In</strong> and <strong>Fade Out</strong> are set in milliseconds and
              applied as a volume curve at export time, not just during preview.
            </span>,
            <span>
              Multiple audio layers are mixed with <code>amix</code> at export; a single layer
              passes through on its own.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Hosted And Local Timeline Rules" tone="info">
        <GuideList
          items={[
            <span>
              Still-image timeline runs follow the active account&apos;s still-image provider
              (Local, OpenRouter, or HuggingFace).
            </span>,
            <span>
              Video runs, retakes, and Extend Shot follow the active account&apos;s video provider
              (Local or HuggingFace). Hosted routes keep working while the local backend is
              offline.
            </span>,
            <span>
              A clip keeps the LoRAs it was made with, and its AI actions use them again. On the
              Local route, if one cannot be used, the run finishes without it and the inspector
              names it. A hosted route that cannot use them refuses the run and says why.
            </span>,
            <span>
              If a clip was made on OpenRouter or HuggingFace and your account now runs locally, its
              AI actions first ask whether to run there again or on this computer.
            </span>,
            <span>
              Sequence export always runs on the local backend, so an offline backend blocks
              export even for sequences made entirely of hosted output.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Sequence Export" tone="info">
        <GuideList
          items={[
            <span>
              Export MP4 renders what the playback surface previews. If you set an in/out range,
              only that range is rendered; otherwise the full active sequence is exported.
            </span>,
            <span>
              Video is encoded as H.264 MP4. When the sequence has audio, it is mixed to AAC and
              the file is written with <code>+faststart</code> so it starts playing immediately.
            </span>,
            <span>
              The destination must be an <code>.mp4</code> file in a folder that already exists.
            </span>,
          ]}
        />
      </GuideCallout>
    </UserGuideSection>
  );
}
