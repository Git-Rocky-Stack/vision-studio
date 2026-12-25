export const SVD_REFERENCE_ERROR = 'Stable Video Diffusion requires a reference image.';

/**
 * Whether a local video model animates an input image. Only the SVD family
 * does; the backend runs LTX and AnimateDiff as text-to-video and never reads
 * the image (resolve_video_model_strategy in backend/utils/direct_video_generator.py).
 */
export function videoModelUsesInputImage(
  modelId: string,
  models: ReadonlyArray<{ id: string; base_architecture: string }>,
): boolean {
  const family = models.find((model) => model.id === modelId)?.base_architecture || modelId;
  return !/^(ltx|animatediff)/i.test(family);
}

type ClearResolvedGenerationErrorParams = {
  generationType: 'image' | 'video';
  videoModel: string;
  referenceImage: string | null;
};

export function clearResolvedGenerationError(
  currentError: string,
  { generationType, videoModel, referenceImage }: ClearResolvedGenerationErrorParams
) {
  if (
    currentError === SVD_REFERENCE_ERROR &&
    generationType === 'video' &&
    videoModel === 'svd' &&
    referenceImage
  ) {
    return '';
  }

  return currentError;
}
