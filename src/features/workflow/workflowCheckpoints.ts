import { isImageModelInstalled } from '@/store/slices/modelsSlice';
import type { ModelRecord } from '@/types/model';
import { formatCount } from '@/utils/formatUtils';
import { resolveCheckpointRecord } from './workflowLoras';

/**
 * The Model Loader node's checkpoint choices. Run workflow loads an installed
 * checkpoint (by record id); Run on ComfyUI loads one of the connected
 * server's checkpoints (by its ComfyUI name). Nothing is assumed: a value
 * neither list offers is shown as set, marked not found.
 */

/** What the editor knows about the connected ComfyUI server's checkpoints. */
export type ComfyCheckpointList =
  | { status: 'loading' }
  | { status: 'not-connected' }
  | { status: 'error'; message: string }
  | { status: 'connected'; names: string[] };

export interface CheckpointChoice {
  value: string;
  label: string;
  disabled: boolean;
}

export interface CheckpointChoices {
  installed: CheckpointChoice[];
  server: CheckpointChoice[];
}

/**
 * The backend ComfyUI graph guard's model-name rule
 * (backend/utils/sanitization.py sanitize_model_name): letters, digits,
 * `_ - / . @`, and no `..`. A server name outside it (a space, or a Windows
 * subfolder's backslash) would be refused before it reached ComfyUI.
 */
export function isSendableComfyModelName(name: string): boolean {
  return /^[A-Za-z0-9_\-/.@]+$/.test(name) && !name.includes('..');
}

export function buildCheckpointChoices(models: ModelRecord[], server: ComfyCheckpointList): CheckpointChoices {
  const installedModels = models.filter((model) => isImageModelInstalled(models, model.id));
  const installed = installedModels.map((model) => ({
    value: model.id,
    label: model.name || model.id,
    disabled: false,
  }));

  const names = server.status === 'connected' ? server.names : [];
  const serverChoices = names.map((name) => {
    const sendable = isSendableComfyModelName(name);
    const alsoInstalled = sendable && resolveCheckpointRecord(name, installedModels) !== null;
    return {
      value: name,
      label: !sendable ? `${name} (name cannot be sent)` : alsoInstalled ? `${name} (also installed)` : name,
      disabled: !sendable,
    };
  });

  return { installed, server: serverChoices };
}

/** The node's current checkpoint when neither list offers it, so the select still shows it. */
export function findUnknownCheckpoint(choices: CheckpointChoices, current: string): CheckpointChoice | null {
  const value = current.trim();
  if (!value) return null;
  const offered = [...choices.installed, ...choices.server].some((choice) => choice.value === value);
  return offered ? null : { value, label: `${value} (not found)`, disabled: false };
}

export function describeServerCheckpoints(server: ComfyCheckpointList): string {
  switch (server.status) {
    case 'loading':
      return 'Reading the ComfyUI checkpoint list.';
    case 'not-connected':
      return 'No ComfyUI server is connected, so only installed checkpoints are offered.';
    case 'error':
      return `The ComfyUI checkpoint list could not be read: ${server.message}`;
    case 'connected':
      return server.names.length === 0
        ? 'The connected ComfyUI server lists no checkpoints.'
        : `The connected ComfyUI server lists ${formatCount(server.names.length, 'checkpoint')}.`;
  }
}
