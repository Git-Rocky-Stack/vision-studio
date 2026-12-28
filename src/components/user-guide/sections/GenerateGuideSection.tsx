import { GuideCallout } from '../GuideCallout';
import { GuideList } from '../GuideList';
import { GuideStepList } from '../GuideStepList';
import { UserGuideSection } from '../UserGuideSection';

export function GenerateGuideSection() {
  return (
    <UserGuideSection
      id="guide-generate"
      title="Generate"
      summary="Create stills and motion, route jobs through the active provider, and move finished work into Viewer, Timeline, and Assets."
    >
      <GuideList
        items={[
          <span>
            Use <strong>Generate</strong> for full image and video controls,{' '}
            <strong>Quick Generate</strong> for fast still drafts, <strong>Batch Generation</strong>{' '}
            for prompt sets, and <strong>Prompt Studio</strong> when you want to refine a prompt
            before launching. Switch between them with Full, Quick, Batch, and Studio at the top
            of the left dock on the Generate tab.
          </span>,
          <span>
            The main Generate panel can target the active timeline clip, so completed results can
            land directly in the edit instead of staying detached from the story flow.
          </span>,
          <span>
            Completed jobs are added to the asset library and show up in Viewer, so hosted and
            local results stay reviewable in the same place.
          </span>,
        ]}
      />

      <GuideStepList
        steps={[
          {
            title: 'Write or paste your prompt',
            description:
              'Choose Image or Video at the top of the panel, then write in the Prompt card. Open Negative prompt under the prompt toolbar for things to avoid. The toolbar can randomize a starter prompt, AI-enhance it, open prompt history, save it to favorites, or copy it.',
          },
          {
            title: 'Pick a model and aspect ratio',
            description:
              'Pick an installed model in Style and Model, then set the aspect ratio in the Output card. Choose a preset ratio and a size tier (Standard 512, High 768, or Ultra 1024 pixels on the long edge), or choose Custom and set width and height from 256 to 2048. The card shows the resulting size. The run summary above the Generate button shows a typical time, which does not depend on your model or GPU.',
          },
          {
            title: 'Tune Advanced settings if you need to',
            description:
              'For an image run, open the Advanced card to override steps, CFG scale, scheduler, and seed. The defaults are 25 steps, CFG 7.5, the Euler a scheduler, and a random seed (-1). A video run has no Advanced card; set its duration (1 to 10 seconds) and frame rate (12, 16, 24, or 30 FPS) in the Motion card.',
          },
          {
            title: 'Add references and LoRAs when the run needs them',
            description:
              'For a still image, add Reference, ControlNet, or Inpaint Mask layers in the Control tab on Canvas; images attached in Reference Inputs do not change a still run. For Stable Video Diffusion, a Start Frame or the first Reference Inputs image is the source frame. The LoRA mixer is in Control Layers (image) or Motion (video). These advanced inputs require the Local route, with one narrow exception: a single FLUX LoRA from the HuggingFace Hub at weight 1.0 can ride the HuggingFace still-image route.',
          },
          {
            title: 'Generate and review',
            description:
              'For a local run, read Run Readiness above the button first: it says whether the selected model can run on this machine, and why when it cannot. Then click Generate. Progress shows in the panel and the job list. When the job lands, the result is added to the asset library and is ready in Viewer.',
          },
        ]}
      />

      <GuideCallout title="Quick Generate vs Generate" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Quick Generate</strong> is the fast still-image draft surface: a prompt, a
              negative prompt, and minimal controls, for exploring ideas before committing to a
              full setup.
            </span>,
            <span>
              <strong>Generate</strong> is the full panel: references, LoRAs, advanced settings,
              video controls, and timeline-aware targeting.
            </span>,
            <span>
              Both follow the same active account routing and write to the same asset library.
              Quick Generate keeps its own prompt fields; it does not share the Generate draft.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Stage, Viewer, Workflow, and Launchpad Views" tone="info">
        <GuideList
          items={[
            <span>
              The tab bar above the Generate workspace switches the centre view.{' '}
              <strong>Stage</strong> holds the timeline playback surface and the Timeline;{' '}
              <strong>Workflow</strong> opens the node graph editor. In the Studio sub-mode the
              centre shows the Prompt Studio composition preview instead.
            </span>,
            <span>
              <strong>Launchpad</strong> is the starting point: Start buttons for New generation,
              Quick generate, Batch run, and Storyboard; a Recent renders strip that opens a render
              in Viewer; and your Projects, which open in Story, with New project to start one.
            </span>,
            <span>
              <strong>Viewer</strong> reviews your recent outputs (library assets and batch
              results) with their model and seed. Add to Board adds the output to the active
              project as a new scene, Branch Variant loads its settings back into Generate, and
              Send to Edit (Extract to Edit for a video frame) opens it on the Canvas tab.
            </span>,
            <span>
              <strong>Pin Compare</strong> pins up to four outputs. With two or more pinned, the
              compare review opens in Side by Side, Slider, Onion Skin, or Grid mode; Clear Compare
              unpins them all. The Comfortable and Compact toggle sets the thumbnail rail density.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="The Review Dock" tone="info">
        <GuideList
          items={[
            <span>
              The dock on the right keeps finished work in view. On the Generate tab it holds{' '}
              <strong>Gallery</strong>, <strong>Boards</strong>, and <strong>History</strong>; on
              Story and Workflows, Gallery and Boards; on Canvas, Layers and Gallery.
            </span>,
            <span>
              Click a Gallery capture to open it in Viewer. Boards lists your projects with their
              scenes and references, with New Board, Add Scene, and Storyboard buttons.
            </span>,
            <span>
              Drag a divider to resize a dock or the panels inside it; double-click it to reset
              the size. In a narrow window the dock folds away: choose <strong>Review</strong> at
              the right edge to open it and Hide review or Esc to close it.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Iteration History" tone="info">
        <GuideList
          items={[
            <span>
              Every finished generation is recorded in <strong>History</strong> with the settings
              that changed since the one before it. Select an iteration to pin it, add a note, or
              compare it.
            </span>,
            <span>
              <strong>Fork</strong> loads its settings into Generate with the same seed, and the
              next run starts a new branch. <strong>Re-roll</strong> loads them with a random seed
              and stays on the same branch.
            </span>,
            <span>
              <strong>Compare</strong> on two iterations opens Side by Side, Slider, or Grid. Swap
              trades the sides and Clear Compare ends the comparison.
            </span>,
            <span>
              Deleting a branch asks first and never deletes the images or videos in Assets. The
              300 most recent iterations, plus the ones you pinned, are kept between sessions.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Style Presets" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Style</strong>, in the Style and Model card, groups ready-made looks:
              Cinematic, Anime, Photography, Artistic, Illustration, Creative, and Abstract. Open a
              group and choose a style to add its wording to the end of your prompt. Choose it again
              to take the wording out. You can combine several.
            </span>,
            <span>
              The wording is ordinary text in the Prompt field, so you can edit it. Once you change
              it, choosing the style again no longer finds it, and you delete it by hand.
            </span>,
            <span>
              <strong>Add Style</strong> saves your own: a name, and the prompt text it adds. Two
              styles cannot share a name. Yours appear in a Custom group at the top and are kept
              between sessions. Prompt Studio offers built-in styles only.
            </span>,
            <span>
              <strong>Remove</strong>, next to a custom style, asks first. If the style is applied,
              its wording leaves the prompt with it.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Understanding the Controls" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Model</strong> drives both quality and capability. The picker lists the
              models for the current type and marks the ones that are not installed; video models such as LTX-Video and SVD appear
              when the panel is set to Video.
            </span>,
            <span>
              <strong>Sampling Steps</strong> (1 to 50) trade speed for refinement. The default
              of 25 is a good start; more steps take proportionally longer.
            </span>,
            <span>
              <strong>CFG Scale</strong> (1 to 20) controls how strictly the model follows your
              prompt.
              Lower values give the model creative latitude; higher values force literal adherence
              and can introduce artifacts.
            </span>,
            <span>
              <strong>Scheduler</strong> selects the sampler: Euler, Euler a (the default), DPM++
              2M, DPM++ 2M Karras, DPM++ SDE, DPM++ SDE Karras, DDIM, or UniPC.
            </span>,
            <span>
              <strong>CLIP Skip</strong> is for SD 1.5 models: 2 reads the prompt from the layer
              before the last, which many SD 1.5 checkpoints ask for. SDXL always works that way,
              and other models have no such setting.
            </span>,
            <span>
              <strong>Seed</strong> at <code>-1</code> is random; Random fills in a new one. Lock
              a seed when you want to change the prompt or a setting and keep the composition close
              to the previous result.
            </span>,
            <span>
              <strong>Denoising strength</strong> (0.05 to 1, default 0.75) sets how far an image
              run may move away from its source; lower values stay closer. It applies when the
              scene has a visible Reference or Inpaint Mask control layer.
            </span>,
            <span>
              <strong>Start Frame</strong> in the Motion card is the image Stable Video Diffusion
              animates, on the Local route. Without one, the first image in Reference Inputs is
              used: Current Run first, then the scene, then the board. Use a PNG, JPEG, or WebP
              image of up to 24 MB. AnimateDiff and LTX-Video
              work from the prompt alone and ignore the image.
            </span>,
            <span>
              <strong>Clip length</strong> is capped by the model on the Local route: 25 frames for
              Stable Video Diffusion, 32 for AnimateDiff, and 257 for LTX-Video. At 24 FPS the
              first two stop at about 1 and 1.3 seconds, whatever duration you ask for; a lower
              frame rate gives a longer clip. The Motion card warns you when a clip will be cut.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Prompt Studio" tone="info">
        <GuideList
          items={[
            <span>
              <strong>AI Enhance</strong> and <strong>Expand</strong> edit the Prompt Studio draft,
              which feeds the Generate panel, rather than a disconnected editor.
            </span>,
            <span>
              <strong>Weights</strong>: <code>(word:1.3)</code> makes a word count for more,{' '}
              <code>(word)</code> is 1.1 and <code>[word]</code> is 0.9, within 0.1 to 2. They work
              in every prompt box on the built-in engine and ComfyUI; OpenRouter and HuggingFace
              read the marks as plain text. Type <code>{'\\('}</code> and <code>{'\\)'}</code> for
              brackets that are part of the text. FLUX does not use the negative prompt, so weights
              there have no effect.
            </span>,
            <span>
              <strong>LoRAs that cannot be used</strong> do not stop a local run. It finishes
              without them, and Pass Notices in the run summary names each one and says why.
            </span>,
            <span>
              <strong>Negatives</strong> suggests negative prompt terms with the active
              account&apos;s prompt provider (OpenRouter or HuggingFace), and falls back to
              built-in heuristics covering portrait, photo, text, product, landscape, and anime
              cues on the Local route.
            </span>,
            <span>
              <strong>Style Transfer</strong> opens the style presets, which add or remove real
              modifiers on the draft prompt.
            </span>,
            <span>
              Prompt history keeps the most recent 50 prompts on this machine. Save a prompt to
              favorites with Favorite and filter the history to favorites to find it again.
            </span>,
            <span>
              The <strong>template library</strong> applies a prompt template to the draft. Search
              it, filter by category, and favorite the ones you reuse; save the current draft as
              your own template and delete your own templates when you no longer need them. The
              built-in templates cannot be deleted.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="AI Director (Grounded Prompt Assist)" tone="info">
        <GuideList
          items={[
            <span>
              In the AI &amp; Models tab of Settings, turn on Enable retrieval-augmented assist under{' '}
              <strong>AI Director (RAG)</strong> to ground prompt enhancement in your own context. Pick the sources (your prior prompts, your
              asset library, the model-prompting knowledge base), then use Rebuild index.
            </span>,
            <span>
              With the Director on, Prompt Studio reports{' '}
              <strong>Context used: N references</strong> for an assisted prompt, with a{' '}
              <code>(lexical match)</code> note when it falls back from semantic to keyword
              retrieval.
            </span>,
            <span>
              The index is built on this machine and is optional. When prompt assist runs on a
              hosted route, the retrieved excerpts are sent to that provider with your prompt.
              Rebuild or clear the index from Settings as your material changes.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Batch Generation" tone="info">
        <GuideList
          items={[
            <span>
              Each prompt gets its own card: use <strong>Add</strong> for another card, or{' '}
              <strong>Variations</strong> to add four variations of the last prompt. Empty cards
              are skipped, and a batch holds up to 500. Every prompt becomes a separate job with the shared size, model, steps,
              and CFG settings. <strong>Start Batch</strong> runs the queue and{' '}
              <strong>Cancel Batch</strong> stops it.
            </span>,
            <span>
              Results show in the Viewer with your other recent outputs. Once the batch has
              results, Export all and Delete all in the batch panel act on every result.
            </span>,
            <span>
              Build the queue faster with <strong>Import</strong>, which reads prompts from a{' '}
              <code>.txt</code>, <code>.csv</code>, or <code>.json</code> file and adds a card for
              each one. <strong>Export</strong> saves the prompts and settings as a JSON file that
              Import reads back. <strong>Duplicate</strong> copies a card,{' '}
              <strong>Clear</strong> asks first and then Clear All empties the queue (generated
              results are kept), and the seed strategy setting (Random, Fixed, or Increment)
              decides how seeds are assigned across the batch.
            </span>,
            <span>
              Drag a card to reorder the queue; prompts run in card order. Each card shows its
              prompt&apos;s status, so you can see which prompt produced which result. A failed
              prompt is marked failed; there is no retry control, so run it again from a new
              batch.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Hosted Still-Image Routes" tone="accent">
        <GuideList
          items={[
            <span>
              When the active account uses OpenRouter or HuggingFace for still images, Generate,
              Quick Generate, and Batch send the prompt to the configured hosted still-image model
              instead of the local backend.
            </span>,
            <span>
              Hosted still-image runs from Generate, Quick Generate, and Batch can continue even
              while the local backend is offline, on either hosted route (OpenRouter or
              HuggingFace), as long as the active account has a stored key or token and a
              still-image model selected.
            </span>,
            <span>
              OpenRouter results are written to <code>&lt;output root&gt;/openrouter/YYYY-MM-DD/</code>{' '}
              and HuggingFace stills and videos to{' '}
              <code>&lt;output root&gt;/huggingface/YYYY-MM-DD/</code> under your output folder,
              then synced into Assets. There is no separate hosted gallery to chase.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Switch Back To Local When You Need Advanced Image Controls" tone="warning">
        <GuideList
          items={[
            <span>
              ControlNet, inpaint, canvas-guided layers, and reference-image passes remain on the
              local image path.
            </span>,
            <span>
              <strong>LoRAs are Local-first.</strong> The one hosted exception: exactly one
              FLUX-family LoRA with a HuggingFace Hub repo, at weight 1.0, can run on the
              HuggingFace still-image route. Multiple LoRAs, custom weights, local-only files,
              and non-FLUX families all stay Local, and OpenRouter has no LoRA support at all.
            </span>,
            <span>
              <strong>Video generation runs locally or through HuggingFace</strong> depending on
              the active account&apos;s video provider. OpenRouter has no video route, and hosted
              video runs are prompt-only.
            </span>,
            <span>
              If those controls matter for the current run, switch the active account&apos;s
              still-image provider back to Local in Settings before launching, or switch to a
              different account that is already configured for Local.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Over-Budget Fallback" tone="warning">
        <GuideList
          items={[
            <span>
              Before a Local still-image run from the Generate panel, Vision Studio checks whether
              the selected model is likely to fit in VRAM. If it is <strong>over your GPU budget</strong>, a dialog warns
              you instead of letting the run fail with an out-of-memory error mid-generation.
            </span>,
            <span>
              From that dialog you can <strong>route the run to a configured hosted provider</strong>{' '}
              (OpenRouter or HuggingFace, if the active account has one set up),{' '}
              <strong>run locally anyway</strong> (accepting the OOM risk), or cancel. Turn on
              auto-routing under Over-Budget Policy in Settings to skip the dialog.
            </span>,
            <span>
              If no hosted provider can handle the request, the dialog says so and points you to
              add a key and model in Settings. It never silently downgrades or drops the job.
            </span>,
          ]}
        />
      </GuideCallout>
    </UserGuideSection>
  );
}
