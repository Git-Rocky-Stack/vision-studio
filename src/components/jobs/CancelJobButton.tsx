import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { cancelRunningJob } from '@/features/jobs/appJobWatcher';

interface CancelJobButtonProps {
  /** The running job; null while it is still being submitted. */
  jobId: string | null;
  label?: string;
  variant?: 'secondary' | 'ghost';
  size?: 'xs' | 'sm';
  fullWidth?: boolean;
  className?: string;
  'data-testid'?: string;
}

/**
 * Cancels one running job. The run's own status decides when the button goes
 * away: a job the backend would not cancel keeps running and can be tried again.
 */
export function CancelJobButton({
  jobId,
  label = 'Cancel',
  variant = 'secondary',
  size = 'xs',
  ...props
}: CancelJobButtonProps) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const handleCancel = async () => {
    if (!jobId) return;
    setCancellingId(jobId);
    const { success } = await cancelRunningJob(jobId);
    if (!success) setCancellingId(null);
  };

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={!jobId}
      isLoading={jobId !== null && cancellingId === jobId}
      loadingLabel="Cancelling"
      onClick={() => void handleCancel()}
      {...props}
    >
      {label}
    </Button>
  );
}
