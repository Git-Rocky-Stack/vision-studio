import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { UserGuidePage } from '@/pages/UserGuidePage';
import { EDIT_TOOL_SHORTCUTS, REGION_TOOL_SHORTCUTS } from '@/features/edit/useEditToolShortcuts';
import { REGION_TOOL_AVAILABILITY } from '@/features/edit/regionLockGeneration';
import { GettingStartedGuideSection } from './sections/GettingStartedGuideSection';
import { SettingsGuideSection } from './sections/SettingsGuideSection';
import { GenerateGuideSection } from './sections/GenerateGuideSection';
import { CanvasGuideSection } from './sections/CanvasGuideSection';
import { AssetsGuideSection } from './sections/AssetsGuideSection';
import { TimelineGuideSection } from './sections/TimelineGuideSection';
import { StoryGuideSection } from './sections/StoryGuideSection';
import { WorkflowsGuideSection } from './sections/WorkflowsGuideSection';
import { SHORTCUT_GROUPS } from '@/components/ui/KeyboardShortcuts';

afterEach(cleanup);

/** The rendered guide text, whitespace-normalized, for claim checks. */
function textOf(ui: React.ReactElement): string {
  const { container } = render(ui);
  return (container.textContent ?? '').replace(/\s+/g, ' ');
}

/**
 * Each guide claim pinned here was checked against the code it describes. When
 * a test fails, re-read that code before changing the copy: the guide must
 * describe what the app does, not what it used to do.
 */
describe('User Guide accuracy', () => {
  it('names Hugging Face as a BYOK route, not just OpenRouter', () => {
    const text = textOf(<UserGuidePage />);
    expect(text).toMatch(/Hugging Face token/);
    expect(text).not.toMatch(/optional OpenRouter BYOK/);
  });

  it('routes video through Local or HuggingFace, never claiming video is local-only', () => {
    const start = textOf(<GettingStartedGuideSection />);
    expect(start).toMatch(/Motion \/ Video Provider/);
    expect(start).toMatch(/HuggingFace for hosted prompt-only video/);
    cleanup();

    const all = textOf(<UserGuidePage />);
    expect(all).not.toMatch(/Video remains local-only/i);
    expect(all).not.toMatch(/Video generation, retake generation, ControlNet/);
  });

  it('lists the seven Settings tabs SettingsPanel renders', () => {
    const text = textOf(<SettingsGuideSection />);
    expect(text).toMatch(/seven tabs/);
    for (const tab of ['General', 'AI & Models', 'Performance', 'Appearance', 'Notifications', 'User Guide', 'About']) {
      expect(text).toContain(tab);
    }
  });

  it('sends model management to the Foundry and has no Stop Backend control', () => {
    const text = textOf(<SettingsGuideSection />);
    expect(text).toMatch(/Manage in Foundry/);
    expect(text).toMatch(/There is no Stop Backend control/);
    expect(text).toMatch(/HuggingFace token/);
    // String descriptions are not HTML: an entity there renders literally.
    expect(text).not.toContain('&apos;');
  });

  it('states the real generation defaults and OpenRouter output path', () => {
    const text = textOf(<GenerateGuideSection />);
    expect(text).toMatch(/25 steps, CFG 7\.5, the Euler a scheduler/);
    expect(text).toContain('<output root>/openrouter/YYYY-MM-DD/');
  });

  it('describes batch as one card per prompt with no retry control', () => {
    const generate = textOf(<GenerateGuideSection />);
    expect(generate).toMatch(/Each prompt gets its own card/);
    expect(generate).not.toMatch(/one prompt per line/i);
    expect(generate).toMatch(/there is no retry control/i);
    cleanup();

    const assets = textOf(<AssetsGuideSection />);
    expect(assets).toMatch(/There is no retry control/);
  });

  it('lists exactly the edit tool letters the editor binds', () => {
    const text = textOf(<CanvasGuideSection />);
    const toolNames: Record<string, string> = {
      move: 'Move', scale: 'Scale', crop: 'Crop', rotate: 'Rotate', brush: 'Brush',
      eraser: 'Eraser', clone: 'Clone Stamp', heal: 'Heal', text: 'Text', shape: 'Shape',
      pen: 'Pen', hand: 'Hand', zoom: 'Zoom', eyedropper: 'Eyedropper',
    };
    for (const [key, tool] of Object.entries(EDIT_TOOL_SHORTCUTS)) {
      expect(text).toContain(`${toolNames[tool]} (${key.toUpperCase()})`);
    }
    for (const key of Object.keys(REGION_TOOL_SHORTCUTS)) {
      expect(text).toMatch(new RegExp(`\\(${key.toUpperCase()}\\)`));
    }
    expect(text).not.toMatch(/not available yet/);
    expect(text).toMatch(/Alt\+click to set the source/);
    expect(text).toMatch(/Click the first point to close the\s+shape/);
  });

  it('does not promise canvas drop, layer context menus, or Spacebar panning', () => {
    const text = textOf(<CanvasGuideSection />);
    expect(text).not.toMatch(/drop an image/i);
    expect(text).not.toMatch(/Right-click a layer/i);
    expect(text).not.toMatch(/Spacebar/i);
    expect(text).toMatch(/There is no right-click menu on layers/);
    expect(text).toMatch(/Send to Edit/);
  });

  it('describes asset actions as the hover buttons that exist', () => {
    const text = textOf(<AssetsGuideSection />);
    expect(text).not.toMatch(/drop files/i);
    expect(text).not.toMatch(/Right-click an asset/i);
    expect(text).not.toMatch(/Reveal in Folder/);
    expect(text).not.toMatch(/Exports only land inside Home/);
  });

  it('describes manual and smart collections, prompt-based tagging, and custom tags as they work', () => {
    const text = textOf(<AssetsGuideSection />);
    expect(text).toMatch(/A manual collection holds an explicit list of assets/);
    expect(text).toMatch(/A smart collection follows a rule/);
    expect(text).toMatch(/prompt-based tagging mode/);
    // SmartCollectionDialog.tsx: custom tags are made in the dialog and match by prompt
    // word; no UI attaches, edits, or renames a tag on an asset.
    expect(text).toMatch(/add a custom tag in the smart collection dialog/);
    expect(text).not.toMatch(/add your own tags to an asset and edit or remove them/);
    expect(text).not.toMatch(/in the image preview/);
    // Assets lists what the app records; it never scans the output folders.
    expect(text).toMatch(/It does not scan those folders/);
  });

  it('never mentions the removed Auto Save setting or the old AI Tagging Mode label', () => {
    const text = textOf(<UserGuidePage />);
    expect(text).not.toMatch(/Auto ?Save/i);
    expect(text).not.toMatch(/AI Tagging Mode/);
    expect(text).not.toMatch(/AI tagging mode/);
  });

  it('lets Quick Generate run without the backend on any hosted route', () => {
    const text = textOf(<GenerateGuideSection />);
    expect(text).toMatch(
      /Generate, Quick Generate, and Batch can continue even while the local backend is offline, on either hosted route \(OpenRouter or HuggingFace\)/,
    );
    expect(text).not.toMatch(/Quick Generate only runs without the backend/);
  });

  it('names the HuggingFace and Canvas export output folders', () => {
    const generate = textOf(<GenerateGuideSection />);
    expect(generate).toContain('<output root>/huggingface/YYYY-MM-DD/');
    cleanup();

    const canvas = textOf(<CanvasGuideSection />);
    expect(canvas).toContain('<output root>/edits/');
    expect(canvas).toMatch(/Export to Assets/);
  });

  it('puts the canvas right-click menu on the Story tab, where the generation canvas mounts', () => {
    const text = textOf(<CanvasGuideSection />);
    expect(text).toMatch(/right-click menu on the Story tab canvas/);
    expect(text).not.toMatch(/Generate canvas/);
    expect(text).toMatch(/Shift\+F10 or the Menu key/);
  });

  it('covers Region Generate, the History popover, and the tool option buttons', () => {
    const text = textOf(<CanvasGuideSection />);
    expect(text).toMatch(/Create Region Lock/);
    expect(text).toMatch(/Generate Region/);
    expect(text).toMatch(/Invert Mask/);
    // regionLockGeneration.ts: Style Transfer has a masked pass; only Upscale is refused.
    expect(text).toMatch(/Upscale has no region-scoped pass/);
    expect(text).not.toMatch(/Style Transfer and Upscale have no region-scoped pass/);
    expect(REGION_TOOL_AVAILABILITY['style-transfer'].available).toBe(true);
    expect(REGION_TOOL_AVAILABILITY.upscale.available).toBe(false);
    expect(text).toMatch(/Click an entry to jump straight back to that step/);
    expect(text).toMatch(/Clear source/);
    expect(text).toMatch(/Finish path/);
  });

  it('describes batch import, reorder, duplicate, Clear All, and seed strategy', () => {
    const text = textOf(<GenerateGuideSection />);
    expect(text).toMatch(/\.txt, \.csv, or \.json file/);
    expect(text).toMatch(/Drag a card to reorder the queue/);
    expect(text).toMatch(/Duplicate copies a card/);
    expect(text).toMatch(/Clear All empties the queue/);
    expect(text).toMatch(/seed strategy/);
  });

  it('sends batch results to the Viewer and names the batch and layer buttons as rendered', () => {
    // BatchPanel.tsx: results show in the Viewer; the buttons read Add and Clear.
    const generate = textOf(<GenerateGuideSection />);
    expect(generate).toMatch(/Results show in the Viewer/);
    expect(generate).not.toMatch(/filter by All, Completed, Failed, or Favorites/);
    expect(generate).not.toMatch(/Add Prompt/);
    expect(generate).toMatch(/Negatives/);
    expect(generate).not.toMatch(/Negative Suggest/);
    cleanup();

    // LayerPanel.tsx: the header buttons read New, Duplicate, Remove; the row only shows opacity.
    const canvas = textOf(<CanvasGuideSection />);
    expect(canvas).toMatch(/Use the New, Duplicate, and Remove buttons/);
    expect(canvas).not.toMatch(/Layer opacity and blend mode are set on each row/);
  });

  it('covers the Launchpad, Viewer, and prompt template library', () => {
    const text = textOf(<GenerateGuideSection />);
    expect(text).toMatch(/Launchpad is the starting point/);
    expect(text).toMatch(/Pin Compare pins up to four outputs/);
    expect(text).toMatch(/save the current draft as your own template/);
  });

  it('covers first-run setup, the Foundry, the ? overlay, and window close behaviour', () => {
    const text = textOf(<GettingStartedGuideSection />);
    expect(text).toMatch(/Install core, Install everything, or Custom/);
    // provision-overrides.json non_commercial_auto: the full set includes the
    // OpenPose annotator, labelled non-commercial (NonCommercialNotice.tsx).
    expect(text).toMatch(/Install everything includes the OpenPose annotator, which is for non-commercial use only/);
    // ProvisioningCard.tsx runs the shared diskCheck before Install remaining.
    expect(text).toMatch(/Install remaining checks free disk space first/);
    // SecurityBadges.tsx: license_category non-commercial.
    expect(text).toMatch(/Non-commercial tag/);
    for (const section of ['Discover', 'Library', 'Hardware']) {
      expect(text).toContain(section);
    }
    expect(text).toMatch(/Ctrl\/Cmd\+W does not close the Vision Studio window/);
    expect(text).toMatch(/asks you to confirm first/);
    expect(text).toMatch(/Press \? anywhere outside a text field/);
    // The overlay the guide points to really binds ?.
    expect(SHORTCUT_GROUPS.flatMap((g) => g.shortcuts).some((s) => s.chords.some((c) => c.join('') === '?'))).toBe(true);
  });

  it('covers story templates and scene camera moves without promising they render', () => {
    const text = textOf(<StoryGuideSection />);
    expect(text).toMatch(/Templates sub-mode/);
    expect(text).toMatch(/Camera Moves panel/);
    expect(text).toMatch(/not yet applied to playback or MP4 export/);
    // SceneCard.tsx labels the send button "Timeline"; adhoc reference sets persist.
    expect(text).not.toMatch(/Send To Timeline/);
    expect(text).not.toMatch(/only affect the\s+next generation request/);
    expect(text).toMatch(/apply to every Generate run until you remove them/);
  });

  it('covers track deletion, sequence FPS, onion skin, and layer keyframes honestly', () => {
    const text = textOf(<TimelineGuideSection />);
    expect(text).toMatch(/A track you no longer need can be deleted/);
    expect(text).toMatch(/sequence frame rate \(FPS\) can be edited/);
    // Timeline.tsx leaves Space to a focused control (ownsNavigationKeys), so a
    // focused track header takes Enter or Space like any button.
    expect(text).toMatch(/focus it and press Enter or Space,/);
    expect(text).not.toMatch(/Space plays or pauses inside the timeline/);
    expect(text).toMatch(/Onion skin/);
    // keyframes is not in PERSISTED_SOURCE_KEYS (appStore.ts), so they do not survive a restart.
    expect(text).toMatch(/Layer keyframes are not saved yet/);
    expect(text).not.toMatch(/Layer keyframes are saved with your work/);
  });

  it('describes Wipe and Zoom as working transitions (sequenceComposition.ts supports them)', () => {
    const story = textOf(<StoryGuideSection />);
    expect(story).not.toMatch(/Wipe and Zoom are not supported/);
    expect(story).toMatch(/Wipe Left reveals the next scene from the right edge/);
    const timeline = textOf(<TimelineGuideSection />);
    expect(timeline).not.toMatch(/Wipe or Zoom transition, stops the export/);
  });

  it('says a deleted asset leaves its collections (generationSlice prunes them)', () => {
    expect(textOf(<AssetsGuideSection />)).toMatch(/removes the file from disk and takes it out of every collection/);
  });

  it('describes workflows and pipelines as they run and save', () => {
    const text = textOf(<WorkflowsGuideSection />);
    // appStore.ts persists workflowRecords (restoreStoredWorkflows).
    expect(text).not.toMatch(/Workflows are not saved between sessions/);
    expect(text).toMatch(/come back after a restart/);
    // runWorkflowOnComfy records and lands the result like a local run.
    expect(text).toMatch(/A ComfyUI run is recorded under Run Output/);
    // LOCAL_EXECUTABLE_NODES (nodeDefaults.ts) runs Empty Latent and VAE Decode.
    expect(text).not.toMatch(/Empty\s+Latent, VAE Decode, and VAE Loader can be added/);
    expect(text).toMatch(/VAE Loader is not offered/);
    // checkWorkflowExecution.ts is shared by Validate and Run.
    expect(text).not.toMatch(/LoRA limits are checked\s+when you run, not when you validate/);
    // WorkflowNodeInspector.tsx edits node values; workflowConnections.ts types links.
    expect(text).toMatch(/edit its values in the panel under the graph: prompt text, checkpoint/);
    expect(text).toMatch(/Links lists each input with the outputs that can feed it; Not connected removes a link/);
    expect(text).toMatch(/Escape cancels a connection/);
    // comfyRun.ts: prompt fallback, server checkpoint check, values as set.
    expect(text).not.toMatch(/sends the graph with the values stored in its nodes/);
    expect(text).toMatch(/fills an empty prompt from the active scene, then the draft/);
    expect(text).toMatch(/refuses a checkpoint the server does not have/);
    // workflowSamplers.ts maps the Sampler onto a local sampler; denoise must be 1.
    expect(text).toMatch(/A local run maps the Sampler's sampler name and scheduler onto a local sampler/);
    expect(text).toMatch(/denoise other than 1, blocks a local run/);
    // nodeDefaults.ts: the Model Loader starts empty.
    expect(text).toMatch(/The Model Loader starts empty/);
    // pixelSteps.ts runs the five pixel steps; Custom is not offered.
    expect(text).not.toMatch(/no backend operation yet/);
    expect(text).toMatch(/A Custom step saved by an earlier version cannot run/);
    // stepParams.ts and PipelineNodeConfig.tsx offer only what runs.
    expect(text).toMatch(/Upscale offers Real-ESRGAN, Real-ESRGAN Anime and Lanczos/);
    expect(text).not.toMatch(/SwinIR|CodeFormer|RMBG/);
    expect(text).toMatch(/Background Remove uses U2-Net with an Edge refinement setting/);
    expect(text).toMatch(/Style Transfer offers the same six styles as the AI Tools/);
    // pixelStepEngine.ts runs the pixel steps in a worker.
    expect(text).toMatch(/run in the background, so the app stays responsive/);
    // runPipelineExecution.ts keeps a step's notice.
    expect(text).toMatch(/If Face Restore finds no faces, its step says so/);
    // pipelineSlice.ts refuses edits to built-ins; the button is Duplicate.
    expect(text).not.toMatch(/Choose Copy/);
    expect(text).toMatch(/Built-in pipelines are read-only/);
  });

  it('lists only timeline keys Timeline.tsx handles', () => {
    const text = textOf(<TimelineGuideSection />);
    expect(text).not.toMatch(/J\/K\/L/);
    expect(text).not.toMatch(/Shift\+I/);
    expect(text).not.toMatch(/typically I and O/);
    // Timeline.tsx: a control reached with the keyboard keeps Space; one a
    // mouse click focused inside the timeline (trackFocusModality) gives it back.
    expect(text).toMatch(/Space plays or pauses\. A button or other control you reached with Tab keeps Space/);
    expect(text).toMatch(/after you click a clip, a track header or the time ruler, Space still plays/);
    expect(text).not.toMatch(/Space plays or pauses, unless a button or other control has focus/);
    expect(text).toMatch(/Left and Right seek 250 ms; hold Shift to seek 1 second/);
    expect(text).toMatch(/Alt\+Left or Alt\+Right nudges it one frame/);
    expect(text).toMatch(/S splits it at the playhead, Ctrl\/Cmd\+D duplicates it/);
  });

  it('keeps the readable step measure', () => {
    render(<SettingsGuideSection />);
    const description = screen.getByText(/The GPU card shows the detected GPU/);
    expect(description.className).toMatch(/max-w-\[\d+ch\]/);
  });
});
