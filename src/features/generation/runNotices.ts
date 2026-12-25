import type { JobStatus } from '@/types/electron';

/**
 * What a finished run did differently from what was asked, in the user's
 * words: the backend's guided-pass notices, then every LoRA it had to leave
 * out. The backend skips a LoRA that is not installed or does not load on the
 * selected model and finishes the run without it (backend/foundry/lora.py), so
 * this report is the only sign that the image was made without it.
 */
export function collectRunNotices(
  result: JobStatus['result'],
  models: ReadonlyArray<{ id: string; name: string }>,
): string[] {
  const guided = (result?.guided as { notices?: unknown } | null | undefined)?.notices;
  const skipped = (result?.loras as { skipped?: unknown } | null | undefined)?.skipped;

  return [
    ...(Array.isArray(guided) ? guided.filter((notice): notice is string => typeof notice === 'string') : []),
    ...(Array.isArray(skipped) ? skipped : []).flatMap((entry: unknown) => {
      const { id, reason } = (entry ?? {}) as { id?: unknown; reason?: unknown };
      if (typeof id !== 'string') return [];
      const name = models.find((model) => model.id === id)?.name ?? id;
      const why =
        reason === 'not installed'
          ? 'it is not installed'
          : 'it could not be loaded on this model. Check that it was made for the same model family';
      return [`The LoRA ${name} was left out of this run: ${why}.`];
    }),
  ];
}
