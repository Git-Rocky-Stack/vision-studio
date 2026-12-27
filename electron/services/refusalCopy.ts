import { START_FRAME_MAX_MEGABYTES } from '../../shared/startFrame';

/**
 * What the app says when the backend refuses a request for a reason the user
 * can act on.
 *
 * The backend tags such a refusal with a code from its registry
 * (backend/utils/refusals.py). toSafeRendererError shows the copy here for a
 * code it knows and the caller's generic message for anything else, so no
 * backend text ever reaches the renderer. refusalCopy.test.ts keeps these
 * keys equal to the backend registry.
 */
export const REFUSAL_COPY: ReadonlyMap<string, string> = new Map([
  ['RATE_LIMITED', 'Too many requests in a short time. Wait a moment and try again.'],

  // Model downloads and trust.
  [
    'pickle-consent-required',
    'This model uses pickle weights, which can run code when they load. Accept the pickle warning for it in the Foundry first.',
  ],
  [
    'remote-code-unsupported',
    'This model needs to run code from its publisher to load, and Vision Studio never runs downloaded code.',
  ],
  ['repo-signals-unverifiable', "Could not check this model's safety details. Check your connection and try again."],
  ['unknown-provision-models', 'One of the selected models is not in the install list. Reopen setup and choose again.'],

  // Model removal.
  [
    'model-is-library-reference',
    'This model comes from one of your library roots. Remove that library root to remove the model. Its files stay on disk.',
  ],
  ['model-not-installed', 'This model is no longer installed.'],
  ['model-files-in-use', 'The model files could not be removed. Close any program using them and try again.'],

  // Pickle to safetensors conversion.
  ['no-pickle-source', 'There is no downloaded pickle file to convert. Download the model first.'],
  ['already-converted', 'A safetensors copy of this model already exists. Delete it before converting again.'],
  ['checkpoint-not-convertible', 'This checkpoint could not be converted to safetensors.'],
  ['conversion-unavailable', 'Converting needs the local AI runtime, which is not ready yet. Finish setup and try again.'],

  // Library roots.
  [
    'library-root-on-network-share',
    'A network share cannot be a library root. Map the share to a drive letter and add that folder instead.',
  ],
  ['library-root-not-found', 'That folder does not exist. Choose another folder.'],

  // Media the backend reads.
  ['media-on-network-share', 'Files on a network share cannot be used. Copy the file to a local folder first.'],
  [
    'media-outside-allowed-folders',
    'This file is outside the folders Vision Studio can read. Import it first, or move it into the outputs folder or a library root.',
  ],
  ['media-path-invalid', 'This file could not be found or opened.'],
  ['source-not-found', 'The source file is no longer on disk.'],
  ['start-frame-invalid', 'The Start Frame could not be read. Use a PNG, JPEG or WebP image.'],
  ['start-frame-too-large', `The Start Frame is over ${START_FRAME_MAX_MEGABYTES} MB. Use a smaller image.`],

  // Timeline export destination.
  ['export-path-on-network-share', 'Exports cannot be saved to a network share. Choose a local folder.'],
  ['export-folder-missing', 'The folder chosen for the export no longer exists. Choose another folder.'],
  ['export-path-invalid', 'The export cannot be saved there. Choose an .mp4 file name in a local folder.'],

  // Guided generation.
  ['guided-source-missing', 'A guide image is no longer on disk. Add it again or hide that layer.'],
  [
    'guided-model-not-installed',
    'A ControlNet or IP-Adapter model this setup needs is not installed. Install it from the Foundry first.',
  ],
  [
    'guided-setup-unsupported',
    'The chosen model does not support this combination of guide layers. Hide some layers or switch models.',
  ],
  [
    'guided-stack-too-large',
    'These guide layers need more GPU memory than is free. Hide some layers or choose a smaller model.',
  ],
  ['flux-fill-not-installed', 'FLUX inpainting needs the FLUX.1 Fill model. Install it from the Foundry first.'],
  [
    'background-weights-not-installed',
    'Background replacement needs the U2-Net weights. Install them from the Foundry first.',
  ],

  // Edit tools.
  ['upscale-too-large', 'The upscaled image would be too large. Choose a smaller scale or a smaller image.'],

  // ComfyUI graphs.
  ['comfy-not-connected', 'Running a workflow graph needs a connected ComfyUI server. Start ComfyUI and try again.'],
  [
    'comfy-graph-unsupported',
    'This workflow graph uses something Vision Studio will not run. Only image graphs that pass the safety check can run.',
  ],
]);
