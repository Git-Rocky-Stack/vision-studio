import { GuideCallout } from '../GuideCallout';
import { GuideList } from '../GuideList';
import { GuideStepList } from '../GuideStepList';
import { UserGuideSection } from '../UserGuideSection';

export function StoryGuideSection() {
  return (
    <UserGuideSection
      id="guide-story"
      title="Story"
      summary="Plan the board, import scripts, manage scene references, and hand scenes off to the timeline."
    >
      <GuideList
        items={[
          <span>
            Story manages scene cards, prompts, ordering, transitions, scene references,
            characters, and reusable board context for the active project.
          </span>,
          <span>
            Character and Element libraries stay attached to the project so scenes can share
            visual language without duplicating setup across every card.
          </span>,
          <span>
            Use <strong>Build Timeline</strong> for the full project or{' '}
            <strong>Timeline</strong> on an individual scene card when you want to advance
            selected story beats into editorial.
          </span>,
        ]}
      />

      <GuideStepList
        steps={[
          {
            title: 'Create or open a project',
            description:
              'Story works in the context of the active project. Use the project switcher in the header to create, rename, or open a project; with no project open, Story offers New Project.',
          },
          {
            title: 'Add scene cards',
            description:
              'Use Add Scene in the Story toolbar; a new card is named Scene 1, Scene 2, and so on. Each scene holds a name, prompt, scene-level references, assigned characters, and a transition to the next scene. Story has no field to rename a scene or edit its prompt; a scene from a script import takes its name and prompt from the draft. Hover or select a card to show its buttons: Copy duplicates it, and Delete removes it after you confirm.',
          },
          {
            title: 'Assign characters and elements',
            description:
              'Both libraries belong to the project. Add in the Characters library creates a character named Character 1, Character 2, and so on. With a scene selected, click a character card to assign it to that scene (click again to remove it); assigned characters show as chips under the scene card, and Remove on a chip unassigns it. Elements are not added by hand: committing a script import adds them, linked to the scenes they appear in.',
          },
          {
            title: 'Pick transitions and order scenes',
            description:
              'Drag a scene by its Move handle, or use Up and Down on the card, to reorder. Click the transition indicator between cards to open the transition picker: choose Cut, Fade, Dissolve, Wipe Left, Wipe Right, or Zoom, set a Duration from 0.1 to 5 seconds (a cut is instant), and choose Done. Wipe Left reveals the next scene from the right edge and Wipe Right from the left edge; Zoom enlarges the outgoing scene as it fades into the next. Every transition plays in the timeline preview and is rendered into the MP4 export.',
          },
          {
            title: 'Send to timeline',
            description:
              'Use Build Timeline to derive one clip per scene into the project sequence, or Timeline on a single card. Beat markers and reference context come along automatically.',
          },
        ]}
      />

      <GuideCallout title="Script Import Review" tone="info">
        <GuideStepList
          steps={[
            {
              title: 'Open Import Script',
              description:
                'Use Import Script in the Story toolbar and paste screenplay pages, an outline, or a rough brief, with an optional Draft title, then choose Generate Draft. The importer stages a draft of scenes and elements instead of writing directly into the live board.',
            },
            {
              title: 'Review parsed scenes and elements',
              description:
                'The review surface lists each candidate scene and element. Use Remove or Restore on a scene and Discard or Restore on an element to drop or keep it, edit scene names, prompt seeds, and summaries, edit element names, and use Unlink to remove an element from a scene if the parser guessed wrong.',
            },
            {
              title: 'Commit the draft',
              description:
                'Choose Commit to Storyboard once the structure looks right (or Commit on the draft banner). It stays disabled until blocking issues are resolved and at least one scene is kept. Accepted scenes are added to the project board, each with its prompt seed (or summary) as its prompt, and accepted elements to the Element library; dropped items are discarded. Discard throws the whole draft away.',
            },
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Characters &amp; Elements" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Characters</strong> hold a name and per-feature locks: Face, Body, Style,
              and Pose each toggle on the card. A character card shows how many scenes use it,
              and Delete removes it after you confirm. Story has no field to rename a character
              or attach reference images to it yet.
            </span>,
            <span>
              <strong>Elements</strong> are reusable concepts (characters, locations, objects,
              styles) you want to keep visually consistent across multiple scenes without
              re-typing the same prompt fragment.
            </span>,
            <span>
              Both libraries are project-scoped, so each project keeps its own visual language.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Scene Camera Moves" tone="info">
        <GuideList
          items={[
            <span>
              With a scene selected, the <strong>Camera Moves</strong> panel adds camera keyframes
              to that scene. Each keyframe sets Pan X, Pan Y, Zoom, and Rotation at its time, with
              an interpolation and an easing strength. The first keyframe sits at 0 s and each new
              one lands one second after the last, at the neutral camera.
            </span>,
            <span>
              Add creates a keyframe. Select a keyframe by its time to edit it; Delete removes the
              selected keyframe. A scene with camera keyframes is badged CAM in the
              timeline&apos;s Storyboard mode. Camera moves are saved with the scene; they are not
              yet applied to playback or MP4 export.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Story Templates" tone="info">
        <GuideList
          items={[
            <span>
              Switch Story to the <strong>Templates</strong> sub-mode to browse project templates.
              Search them, filter by All, YouTube, Social, Marketing, Art, or Mine, sort them by
              Popular, Newest, or Name, and switch between the Cards and Compact views.
            </span>,
            <span>
              <strong>Use Template</strong> loads a template&apos;s model, size, prompt, negative prompt,
              steps, and CFG into Generate, creates a project named after the template, and switches to
              the Generate tab.
            </span>,
            <span>
              <strong>Create Template</strong> saves your own template. Your templates can be
              exported as a <code>.vst</code> file or deleted, and the Mine filter offers Import
              template to bring one back in. Built-in templates have no Export or Delete.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="References Stay Scoped" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Project (board) references</strong> hold project-wide style and character
              images that every scene on the board shares.
            </span>,
            <span>
              <strong>Scene references</strong> stay attached to the selected scene and come
              before the board references when Stable Video Diffusion needs a source frame.
            </span>,
            <span>
              <strong>Current Run references</strong> live in the Reference Inputs card on the
              Generate tab, not on the board. They are kept for the active project and scene
              until you remove them, and come before both of the others.
            </span>,
            <span>
              References supply the source frame for <strong>Stable Video Diffusion</strong> when
              no Start Frame is set. They do not change a still-image run; for that, add a Reference
              layer in the Control tab on Canvas.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="From Story To Timeline" tone="accent">
        <GuideList
          items={[
            <span>
              <strong>Build Timeline</strong> creates or reuses the project sequence and derives
              one clip per scene, in scene order. A scene with no frame yet gets a placeholder
              clip, and scenes that already have a clip are updated instead of duplicated. New
              clips are added at the end of the sequence.
            </span>,
            <span>
              <strong>Timeline</strong> on an individual scene card does the same for just that
              scene, which is useful when the rest of the project has already been edited.
            </span>,
            <span>
              Each build also sets the outgoing transition of every storyboard clip on the
              sequence from its scene&apos;s transition, replacing a transition you changed on the
              timeline. Change scene transitions in Story to keep them.
            </span>,
            <span>
              After a build, a status banner summarizes what was added, updated, or skipped and
              offers Open Timeline, which shows the timeline in the Stage view of the Generate
              tab.
            </span>,
          ]}
        />
      </GuideCallout>
    </UserGuideSection>
  );
}
