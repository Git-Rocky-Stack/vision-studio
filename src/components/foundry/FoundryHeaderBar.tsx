import { useAppStore } from '@/store/appStore';
import { Led } from '@/components/hardware';
import { ModelTokensBar } from './ModelTokensBar';

/**
 * Foundry header: a live GPU summary chip (from the hardware profile) plus the
 * HF/CivitAI token inputs. The chip mirrors the detected accelerator so the
 * acquisition surface always shows what the machine can run against.
 */
export function FoundryHeaderBar() {
  const hardwareProfile = useAppStore((s) => s.hardwareProfile);
  const backendConnected = useAppStore((s) => s.systemInfo.backendConnected);

  // The profile is read through the backend, so with the backend down no
  // answer is coming: say so rather than promise a detection that never ends.
  const pendingLabel = backendConnected ? 'Detecting' : 'Backend offline';
  const gpuLabel = hardwareProfile
    ? (hardwareProfile.gpu_name ?? (hardwareProfile.gpu_available ? 'GPU detected' : 'CPU only'))
    : pendingLabel;
  const ready = Boolean(hardwareProfile?.gpu_available);

  return (
    <div className="flex flex-col gap-4 border-b border-border pb-4 md:flex-row md:items-start md:justify-between">
      <div className="flex flex-col gap-1 self-start pt-1">
        {/* A readout, not a control: the label, the detected device, its LED. */}
        <div className="inline-flex items-center gap-2">
          <span className="mono-label text-text-muted">GPU</span>
          {hardwareProfile ? (
            <>
              <span className="data-mono text-text-primary">{gpuLabel}</span>
              <Led color={ready ? 'play' : 'rec'} size={6} />
              <span className="sr-only">{ready ? 'GPU ready' : 'No GPU available'}</span>
            </>
          ) : (
            <span className="mono-label text-text-body">{gpuLabel}</span>
          )}
        </div>
        {!hardwareProfile && !backendConnected && (
          <p className="max-w-[40ch] type-caption">
            Start the backend from Settings to read this machine&apos;s GPU and check model fit.
          </p>
        )}
      </div>
      <div className="w-full md:max-w-md">
        <ModelTokensBar />
      </div>
    </div>
  );
}
