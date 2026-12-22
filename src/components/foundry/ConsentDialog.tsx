import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface ConsentDialogProps {
  open: boolean;
  modelName: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Security consent gate shown before acquiring a pickle checkpoint, which can
 * run arbitrary code the instant it deserializes. Wraps the shared
 * focus-trapped ConfirmDialog so the consent grant is an explicit, informed
 * action. Pickle is the only consent the app asks for: a model that needs
 * trust_remote_code is refused outright (it shows as Unsupported, and the
 * backend refuses such a grant with remote-code-unsupported).
 */
export function ConsentDialog({ open, modelName, onConfirm, onCancel }: ConsentDialogProps) {
  return (
    <ConfirmDialog
      open={open}
      title="Pickle checkpoint: security risk"
      message={`"${modelName}" is distributed as a pickle checkpoint, which can run arbitrary code the moment it loads. Only continue if you trust the publisher. Prefer a safetensors build when one is available.`}
      confirmLabel="I understand, continue"
      cancelLabel="Cancel"
      variant="danger"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
