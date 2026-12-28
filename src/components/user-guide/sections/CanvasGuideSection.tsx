import { GuideCallout } from '../GuideCallout';
import { GuideList } from '../GuideList';
import { GuideStepList } from '../GuideStepList';
import { UserGuideSection } from '../UserGuideSection';

export function CanvasGuideSection() {
  return (
    <UserGuideSection
      id="guide-canvas"
      title="Canvas"
      summary="Use Canvas as the finishing surface for layered image edits, masks, AI tool passes, and reference-aware refinement."
    >
      <GuideList
        items={[
          <span>
            The Canvas tab is the layer editor. The left dock holds the tool strip and the
            Properties panel; the right dock holds Layers and the Gallery.
          </span>,
          <span>
            Use Layers to preserve ordering and visibility while refining the active image instead
            of flattening every change into a single destructive pass.
          </span>,
          <span>
            Canvas is the place to continue working after a Generate, Workflow, Batch, or Timeline
            still becomes the active image.
          </span>,
        ]}
      />

      <GuideStepList
        steps={[
          {
            title: 'Bring an image onto the canvas',
            description:
              'Use Send to Edit in the Viewer (which lists your library assets and batch results) or in the right-click menu on the Story tab canvas. For a video, use Extract to Edit in the Viewer or Extract frame on its tile in Assets. To edit a library image, choose Open on its tile in Assets, then Send to Edit in the Viewer on the Generate tab. The image becomes the base layer.',
          },
          {
            title: 'Pick a tool from the tool strip',
            description:
              'The strip has one row per group: Selection & Transform, Drawing, Shapes & Text, and Navigation (see the tour below). Each pad shows a short word, such as Erase for Eraser and Clone for Clone Stamp. Hover a pad to see the tool name and its keyboard shortcut, or press the letter while the Canvas tab is open.',
          },
          {
            title: 'Set the tool in Tool options',
            description:
              'Brush, Eraser, Clone Stamp, Heal, Shape, and Pen show their settings under the tool strip: size, colour, hardness, opacity, shape kind, outline and fill. [ and ] step the brush size for the painting and retouch tools.',
          },
          {
            title: 'Adjust the image in the Properties panel',
            description:
              'The Properties panel has Adjust, Filters, Crop, Text, AI Tools, Control, and Region tabs. Each row in the Layers panel shows the layer opacity and sets its blend mode; a text layer has its own opacity slider in the Text tab.',
          },
          {
            title: 'Run an AI Tool when you need a pass',
            description:
              'Open the AI Tools tab for background removal, AI upscale, style transfer, generative fill, face enhancement, object removal, and AI expand. These run on the local backend.',
          },
          {
            title: 'Use undo and redo while you iterate',
            description:
              'Ctrl/Cmd+Z undoes canvas edits (layers, strokes, adjustments, and filters); Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z redoes them. The keys work from anywhere in the app except text fields, and the history keeps up to 100 steps. They do not undo work in other panels.',
          },
        ]}
      />

      <GuideCallout title="Tool Strip Tour" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Selection &amp; Transform</strong>: Move (V), Scale (T), Crop (C), Rotate
              (R), for repositioning, resizing, cropping, and rotating.
            </span>,
            <span>
              <strong>Drawing</strong>: Brush (B), Eraser (E), Clone Stamp (S), and Heal (J), for
              painting, erasing, and retouching the image.
            </span>,
            <span>
              <strong>Shapes &amp; Text</strong>: Text (X), Shape (U), and Pen (P), for text,
              rectangles, ellipses, lines, arrows, and freeform paths on top of the image.
            </span>,
            <span>
              <strong>Navigation</strong>: Hand (H) to drag the view, Zoom (Z) to click in
              (Shift+click out), and Eyedropper (I) to sample a color into the brush and the
              selected text layer. The mouse wheel zooms with any tool.
            </span>,
            <span>
              While the Control or Region tab is open, the letters switch to the mask tools:
              Select (V), Rectangle (R), Lasso (L), Brush (B), Eraser (E), and Invert mask (I).
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Control Layers" tone="info">
        <GuideList
          items={[
            <span>
              The <strong>Control</strong> tab guides a Generate run with canvas layers: ControlNet
              for structure, Reference for look, and Inpaint Mask to repaint one area. Control
              layers belong to a scene, so select a scene in Story first.
            </span>,
            <span>
              Every layer needs a mask drawn on the canvas. A ControlNet layer also needs a source
              image and a preprocessor (canny, depth, normal, openpose, or scribble, depending on
              the model). The panel reads Layer ready for generation when nothing is missing, and
              links to the Foundry when a model it needs is not installed.
            </span>,
            <span>
              On a ControlNet layer, set Weight, Start Step, and End Step to control how strongly
              and for how long it steers the run. The steps are a percent of the run, from 0 to 100,
              so 0 to 50 steers only the first half. Start Step must be lower than End Step. A
              Reference layer has Weight only. An Inpaint Mask can carry its own prompt. Hide a layer to keep it without
              using it.
            </span>,
            <span>
              A Reference layer takes its picture from Source Path, the full path of an image file.
              One visible Reference layer runs as image-to-image over the whole frame; two or more
              run as IP-Adapter references on SD 1.5, SDXL, and FLUX.1 [dev].
            </span>,
            <span>
              Not every model takes every combination. FLUX.1 schnell and SD 3.5 Medium have no
              ControlNet support, and the app refuses a setup the model cannot run before it
              starts.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Retouching: Clone Stamp and Heal" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Clone Stamp (S)</strong> copies one part of the image over another.
              Alt+click to set the source, then paint. The source follows the brush, so later
              strokes keep the same distance from it until you Alt+click a new one.
            </span>,
            <span>
              <strong>Heal (J)</strong> removes blemishes, dust, and small objects. Paint over the
              spot and Heal finds matching texture nearby, then blends it into the colour and light
              around the stroke. Alt+click first to heal from a source you choose instead.
            </span>,
            <span>
              Size, Hardness, and Opacity are in Tool options, which also show the current source.
              Clear source drops a source you set (Heal goes back to finding texture
              automatically). Retouching changes the image's own pixels, under the adjustments,
              filters, text, and shapes; every stroke is one undo step, and Compare shows the
              image without it. Clear retouching removes all of it at once.
            </span>,
            <span>
              Retouching needs readable pixels. An image the app cannot read back shows a notice
              instead of painting.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Shapes and Paths" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Shape (U)</strong>: pick Rectangle, Ellipse, Line, or Arrow in Tool options,
              then drag on the image. Hold Shift for a square, a circle, or a 45-degree line.
            </span>,
            <span>
              <strong>Pen (P)</strong>: click to place points. Click the first point to close the
              shape; double-click or press Enter to finish an open path. Backspace removes the last
              point and Esc cancels. Once points are placed, Tool options also offer Finish path,
              Close shape, and Cancel buttons. Turn on Smooth curves for flowing lines instead of
              corners.
            </span>,
            <span>
              Every shape and path is its own layer with an outline colour and width and an
              optional fill. Select one and the Tool options restyle it; switch to Move, Scale, or
              Rotate to transform it.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Text" tone="info">
        <GuideList
          items={[
            <span>
              In the <strong>Text</strong> tab, type under Content, set the look, and choose{' '}
              <strong>Add Text</strong>. The text lands in the centre of the image as its own layer.
              The Text tool (X) opens this tab.
            </span>,
            <span>
              Select a text layer, on the canvas or in Layers, and the tab shows Editing and its
              name: every control then changes that layer. Add Text still adds another one. Move,
              Scale, and Rotate place it, and Delete asks first.
            </span>,
            <span>
              Choose from 10 fonts, a Size from 12 to 200, five weights from Light to Bold, Italic,
              Underline, Left, Center, or Right alignment, and a Color. Letter Spacing, Line Height,
              and Opacity are at the bottom.
            </span>,
            <span>
              <strong>Text shadow</strong> adds a shadow with its own offset, blur, and colour.{' '}
              <strong>Text stroke</strong> outlines the letters, with a width up to 10 and its own
              colour. Both start off.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Filters" tone="info">
        <GuideList
          items={[
            <span>
              The <strong>Filters</strong> tab has 12 looks, shown on your own image. Narrow them
              with Cinematic, Vintage, B&amp;W, Portrait, Landscape, or Creative. Choose a look to
              apply it, and choose it again to take it off.
            </span>,
            <span>
              <strong>Intensity</strong> appears once a look is on. It starts at 100% and blends
              toward the unfiltered image as you lower it. With several looks on, it sets them all
              together, not one at a time.
            </span>,
            <span>
              <strong>Stack filters</strong> is off at first, so a new look replaces the last one.
              Turn it on to combine looks; they apply in the order you chose them.
            </span>,
            <span>
              Filters work on the image, after the Adjust settings. Text and shapes on top keep
              their own colours.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Crop, Rotate, and Flip" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Aspect ratio</strong>: Free keeps the whole frame. 1:1, 16:9, 9:16, 4:3, and
              3:2 keep the largest area of that shape from the centre. Custom keeps a centred area
              of the width and height you type, in pixels, up to the size of the image. There is no
              frame to drag on the canvas; Crop area shows the size you will get, before any
              rotation.
            </span>,
            <span>
              <strong>Rotation</strong> turns the image from -45 to 45 degrees in half-degree steps;
              positive values turn it clockwise. The frame grows to hold the turned image, and its
              new corners are transparent. <strong>Flip</strong> mirrors it Horizontal (left to
              right), Vertical (top to bottom), or both.
            </span>,
            <span>
              Nothing changes until you choose <strong>Apply Crop</strong>. It crops first, then
              turns and flips, and saves the result to Assets as a new image. The original file
              stays as it was.
            </span>,
            <span>
              Text, shapes, retouching, adjustments, and filters you have not exported become part
              of the cropped image: Apply Crop saves the picture as the canvas shows it to Assets
              first. The canvas and its undo history then start again with the new image, so crop
              first if you want to keep them editable.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Layers" tone="info">
        <GuideList
          items={[
            <span>
              Each layer has its own visibility, opacity, and blend mode. Double-click a layer
              name, press F2, or choose Rename to rename it.
            </span>,
            <span>
              Drag a layer by its Move handle to reorder it (or focus the handle and press Arrow Up
              or Arrow Down); top layers paint over lower ones. Choose Hide to hide a layer without
              deleting it, and Lock to prevent accidental edits.
            </span>,
            <span>
              Use the New, Duplicate, and Remove buttons in the panel header; Remove asks before it
              deletes the selected layer. There is no right-click menu on layers.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="AI Tools" tone="accent">
        <GuideList
          items={[
            <span>
              <strong>Background Removal</strong> with adjustable Edge Refinement and an optional
              Replace Background prompt that re-fills the cut-out area.
            </span>,
            <span>
              <strong>AI Upscale</strong> at 2x or 4x with General, Face, or Anime model variants.
            </span>,
            <span>
              <strong>Style Transfer</strong> with built-in presets (Van Gogh, Monet, Ukiyo-e,
              Comic, Watercolor, Pencil Sketch) and a strength slider.
            </span>,
            <span>
              <strong>Generative Fill</strong>, <strong>Face Enhancement</strong>,{' '}
              <strong>Object Removal</strong>, and <strong>AI Expand</strong> (outpaint) for
              fill-in, restoration, removal, and outward extension respectively.
            </span>,
            <span>
              AI tools work on the picture as the canvas shows it: changes you have not exported are
              saved to Assets first and become part of the result. If you open another image or
              change this one while a tool runs, the canvas keeps your work and the result waits in
              Assets. <strong>Cancel</strong> stops a tool that is running.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Region Lock: Generate Region" tone="accent">
        <GuideStepList
          steps={[
            {
              title: 'Create a region',
              description:
                'Region locks belong to a scene, so select a scene first. Open the Region tab in the Properties panel and choose Create Region Lock. Draw its mask on the canvas with the mask tools: Rectangle (R), Lasso (L), Brush (B), and Eraser (E).',
            },
            {
              title: 'Pick the AI tool and prompt',
              description:
                'Give the region a name and choose its AI Tool. Generative Fill fills the mask from the region prompt and Style Transfer restyles the masked area from it while keeping its structure, so both need a prompt; Remove clears the masked content and fills it from the surroundings. Strength sets how strongly the pass applies, and Blend Edges with Feather softens the seam where the result meets the image. Turn on Invert Mask to apply the pass to everything outside the drawn mask instead.',
            },
            {
              title: 'Generate Region',
              description:
                'Choose Generate Region. The pass runs on the local backend over the current image, which must be a still loaded from Assets; the result is added to Assets and becomes the canvas image. Upscale has no region-scoped pass, so it is shown disabled; upscale the whole image from the AI Tools tab instead.',
            },
          ]}
        />
      </GuideCallout>

      <GuideCallout title="History, Before/After, and Export to Assets" tone="info">
        <GuideList
          items={[
            <span>
              <strong>History</strong> in the Properties panel toolbar lists every edit with the
              time it was made. Click an entry to jump straight back to that step; later steps stay
              listed until you make a new edit.
            </span>,
            <span>
              <strong>Compare</strong> (Before/After) shows the original image without your edits,
              so you can judge a change without undoing it.
            </span>,
            <span>
              <strong>Export</strong> (Export to Assets, in the same toolbar) flattens
              the image with its adjustments, filters, retouching, text, and shapes into a PNG,
              saves it to <code>&lt;output root&gt;/edits/</code>, and adds it to Assets. Turn
              Compare off first; export is disabled while it is on.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="The Story Tab Canvas" tone="info">
        <GuideList
          items={[
            <span>
              The Story tab centre shows the current image on a preview canvas. The mouse wheel
              zooms, + or = zooms in, - zooms out, and 0 resets zoom and pan. Shift+drag or a
              middle-button drag pans.
            </span>,
            <span>
              Right-click it (or focus it and press Shift+F10 or the Menu key) for the canvas
              menu: Copy Image,
              Save As, Send to Edit, Refine with one of your pipelines, Generation Info, Open in
              Explorer, Zoom to Fit, and Zoom to 100%.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Reference-Aware Finishing" tone="info">
        <p>
          Current-run, scene, and project references collect the images that define a look, a
          character, or a composition. They supply the source frame for Stable Video Diffusion; to
          steer a still image, use a Reference control layer instead. When the canvas image is
          saved in Assets, Round-trip this
          frame in the Properties panel adds it to the selected clip, scene, or project references:
          pick a Reference slot (Style, Composition, Character, Pose, or Motion) and choose Add
          reference. With a timeline clip selected, Set clip poster makes the frame that
          clip&apos;s poster.
        </p>
      </GuideCallout>

      <GuideCallout title="Local-Only Image Controls" tone="warning">
        <p>
          Canvas-oriented image controls such as inpaint, ControlNet, generative fill, face
          enhancement, and other guided passes stay on the local backend route. Use the Local
          still-image provider when your pass depends on canvas structure or reference-driven
          image edits. Hosted still-image routes (OpenRouter and HuggingFace) are prompt-only and
          refuse these inputs.
        </p>
      </GuideCallout>
    </UserGuideSection>
  );
}
