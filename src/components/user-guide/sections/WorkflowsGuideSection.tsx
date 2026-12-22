import { GuideCallout } from '../GuideCallout';
import { GuideList } from '../GuideList';
import { GuideStepList } from '../GuideStepList';
import { UserGuideSection } from '../UserGuideSection';

export function WorkflowsGuideSection() {
  return (
    <UserGuideSection
      id="guide-workflows"
      title="Workflows"
      summary="Build node graphs, validate real execution requests, run repeatable still-image jobs, and pair with Pipelines for refinement chains."
    >
      <GuideList
        items={[
          <span>
            Use <strong>Workflows</strong> for node graph authoring, validation, and still-image
            execution. Graphs can be exported as ComfyUI API JSON, imported from it, or run on a
            ComfyUI server.
          </span>,
          <span>
            <strong>Validate</strong> previews the resolved request for the active workflow
            (model, size, steps, CFG, sampler, and prompt) and lists any execution issues before you run
            it.
          </span>,
          <span>
            The Run Output list records the active workflow&apos;s recent runs, so you can see
            which execution completed, failed, or is still in progress.
          </span>,
        ]}
      />

      <GuideStepList
        steps={[
          {
            title: 'Pick a workflow',
            description:
              'The Workflow Library lists the built-in workflows (Image generation baseline and Storyboard frame) plus any graph you import. Click one to load its node graph. A graph imported from ComfyUI JSON is added to the library as a new workflow. Workflows are saved as you work: imported graphs, graph edits, the pan and zoom of each graph, and run history come back after a restart. A run the restart cut off is marked failed.',
          },
          {
            title: 'Edit the node graph',
            description:
              'Pick a Node type above the graph and choose Add node. Select a node to edit its values in the panel under the graph: prompt text, checkpoint, seed, steps, CFG, sampler name, scheduler, denoise, width, height, batch size, filename prefix, or a LoRA and its strength. A value out of range is shown as an error and not applied. The Model Loader starts empty: choose an installed checkpoint, or one of the connected ComfyUI server\'s. Links lists each input with the outputs that can feed it; Not connected removes a link, and a link of the wrong type is refused. Or choose Start connection (with an Output choice when the node has several), then click the target node; Cancel connection or Escape cancels a connection. Drag nodes to move them, or focus a node and use the arrow keys (Shift for bigger steps). To remove a node or link, select it and choose Delete in the same panel.',
          },
          {
            title: 'Validate the resolved request',
            description:
              'Click Validate to compute the request the workflow would actually send: model, size, steps, CFG, sampler, and prompt, plus any execution issues. This is your dry run before spending compute. A local run maps the Sampler\'s sampler name and scheduler onto a local sampler (Euler, Euler a, DPM++ 2M, DPM++ 2M Karras, DPM++ SDE, DPM++ SDE Karras, DDIM or UniPC); any other pair, or a denoise other than 1, blocks a local run, because a local run starts from an empty latent. FLUX and SD 3.5 keep their own sampler. The Generate scheduler setting does not apply to workflows.',
          },
          {
            title: 'Run the workflow',
            description:
              'Run workflow stays disabled while blocking issues remain, while the local backend is offline on the Local route, or while the hosted route is missing its key or model. The run is recorded under Run Output, and its result is added to Assets like any other generation and selected in the Viewer on the Generate tab. A failure message appears in the workflow panel.',
          },
          {
            title: 'Export, import, or run on ComfyUI',
            description:
              'Export ComfyUI JSON shows the graph in ComfyUI API format. Paste an API-format prompt into the Import box and choose Import graph to bring one in; the import report lists unsupported nodes and unresolved models. Run on ComfyUI is enabled only for graphs that pass the safety check. It fills an empty prompt from the active scene, then the draft, picks a random seed for -1, sends the sampler, scheduler, and denoise as set, and refuses a checkpoint the server does not have before anything is queued. A ComfyUI run is recorded under Run Output and its result is added to Assets, like a local run.',
          },
        ]}
      />

      <GuideCallout title="Real Execution, Not Just Export" tone="accent">
        <p>
          Workflows run real still-image jobs through the existing generation pipeline. A
          successful workflow run adds its output to Assets, so workflows are first-class
          generation entry points alongside Generate and Quick Generate.
        </p>
      </GuideCallout>

      <GuideCallout title="Validation: What It Catches" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Invalid or unsupported graphs</strong>: a graph that cannot be read, or a
              node type workflow execution does not support. Run workflow accepts Prompt Encode,
              Model Loader, Sampler, LoRA Loader, Empty Latent, VAE Decode, Preview, and Save
              Output nodes; the node picker offers exactly these. An Empty Latent linked to the
              Sampler sets the image size, and its batch size must be 1. VAE Loader is not
              offered; an imported one is kept for ComfyUI export but blocks Run workflow.
            </span>,
            <span>
              <strong>Sampler wiring</strong>: the graph needs exactly one Sampler (KSampler)
              node, its positive input connected to a Prompt Encode node, and its model input
              connected to a Model Loader, directly or through LoRA Loader nodes.
            </span>,
            <span>
              <strong>Route problems</strong>: an offline backend on the Local route, or a hosted
              route that is missing its key or model. On a hosted route, Validate also reports the
              LoRA limits Run would refuse, from the same check.
            </span>,
            <span>
              <strong>Resolved preview</strong>: the model, size, steps, CFG, sampler, and prompt
              that will be sent. Use it to confirm the prompt is what you expect before generating.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Hosted Workflow Route" tone="info">
        <GuideList
          items={[
            <span>
              If the active account uses a hosted still-image route with its key and model set, workflow
              still-image runs can continue even while the local backend is offline.
            </span>,
            <span>
              The resolved preview shows the routed model, which is the model that will actually
              run on a hosted route.
            </span>,
            <span>
              Hosted runs are prompt-only. LoRA Loader chains are refused on OpenRouter; on
              HuggingFace only a single FLUX Hub-hosted LoRA at strength 1.0 can run.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Workflows vs Pipelines" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Workflows</strong> are node graphs that produce a primary output per run:
              the right tool for &quot;this prompt, this model, these settings, generate.&quot;
            </span>,
            <span>
              <strong>Pipelines</strong> (the Pipelines mode of the Workflows tab) are reusable
              refinement chains that run on the image open on the Canvas tab. Each step works on
              the output of the step before it, and the result lands back on the Canvas. Every step
              type in the palette runs: Upscale, Face Restore, Background Remove, and Style
              Transfer through the edit engine, and Denoise, Sharpen, Color Correct, Blur, and
              Crop / Resize on the image itself. A Custom step saved by an earlier version cannot
              run: remove it or turn it off.
            </span>,
            <span>
              Every setting changes what runs. Upscale offers Real-ESRGAN, Real-ESRGAN Anime and
              Lanczos (no AI model, it runs on your computer), and Face enhance adds a GFPGAN pass
              after a Real-ESRGAN upscale. Face Restore uses GFPGAN. Background Remove uses U2-Net
              with an Edge refinement setting. Style Transfer offers the same six styles as the AI
              Tools, an optional description and a strength, and repaints with the image model
              selected in Generate. If Face Restore finds no faces, its step says so and the image
              is unchanged.
            </span>,
            <span>
              Color Correct, Denoise, Sharpen, Blur, Crop / Resize and a Lanczos upscale run in the
              background, so the app stays responsive on large images, and Cancel stops them. A
              pipeline saved by an earlier version loads with choices that no longer exist
              replaced by what runs.
            </span>,
            <span>
              The two compose: a workflow can produce an asset that a pipeline then refines once
              you open that asset on the Canvas.
            </span>,
            <span>
              Built-in pipelines are read-only. Choose Duplicate to make your own copy, which
              opens ready to change its steps, order, and parameters. A built-in you changed in
              an earlier version is kept as your own copy, named with (edited).
            </span>,
          ]}
        />
      </GuideCallout>
    </UserGuideSection>
  );
}
