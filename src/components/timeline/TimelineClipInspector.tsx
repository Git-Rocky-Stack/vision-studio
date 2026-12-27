import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { Led } from '@/components/hardware';
import { useAppStore } from '@/store/appStore';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { cn } from '@/utils/cn';
import type { MediaAsset } from '@/types/media';
import type { TimelineClipRetakeRange, TimelineTransitionType } from '@/types/timeline';
import { ClipRouteChoiceError, runTimelineClipGeneration } from '@/features/timeline/runTimelineClipGeneration';
import { PROVIDER_NAMES, type OffDeviceProvider } from '@/features/accounts/providerRouting';
import { fieldClass } from '@/components/ui/field';

type AiOperation = 'regenerate' | 'variant' | 'extend' | 'retake';

/** Each inspector group is a flat section under a hairline, never a card in a card. */
const SECTION_CLASS = 'mt-4 border-t border-border pt-4';
/** Field labels are instrument labels; the input below stays sans. */
const FIELD_LABEL_CLASS = 'mono-label text-text-muted';
const FIELD_INPUT_CLASS = fieldClass('md', 'mt-1 w-full');
/** Numeric fields hold values, so they read in the data face. */
const NUMBER_INPUT_CLASS = `${FIELD_INPUT_CLASS} data-mono`;

const TRANSITION_OPTIONS: Array<{ value: TimelineTransitionType; label: string }> = [
  { value: 'cut', label: 'Cut' },
  { value: 'fade', label: 'Fade' },
  { value: 'dissolve', label: 'Dissolve' },
  { value: 'wipe-left', label: 'Wipe Left' },
  { value: 'wipe-right', label: 'Wipe Right' },
  { value: 'zoom', label: 'Zoom' },
];

function formatSeconds(ms: number) {
  return (ms / 1000).toFixed(ms % 1000 === 0 ? 1 : 2);
}

function parseSeconds(value: string, fallbackMs: number) {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) {
    return fallbackMs;
  }

  return Math.max(0, Math.round(parsed * 1000));
}

function isStoryboardPlaceholderAsset(asset: MediaAsset | null | undefined) {
  return asset?.metadata?.storyboardPlaceholder === true;
}

function formatRetakeRangeLabel(startMs: number, endMs: number) {
  return `${formatSeconds(startMs)}s to ${formatSeconds(endMs)}s`;
}

function sortRetakeTakesByCreatedAt<T extends { createdAt: string }>(takes: T[]) {
  return [...takes].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function getRetakeStatusClasses(status: TimelineClipRetakeRange['status']) {
  switch (status) {
    case 'accepted':
      return 'border-status-success-border bg-status-success-muted text-status-success';
    case 'candidate':
      return 'border-accent-primary/30 bg-accent-primary-muted text-accent-primary';
    case 'queued':
    case 'rendering':
      return 'border-status-warning-border bg-status-warning-muted text-status-warning';
    default:
      return 'border-border bg-surface text-text-muted';
  }
}

interface TimelineClipInspectorProps {
  className?: string;
  onOpenExportDialog?: () => void;
  exportDisabled?: boolean;
  exportScopeLabel?: string;
}

// The playhead moves every frame during playback. The inspector reads it only
// when a button is pressed, so playback does not re-render the whole panel;
// the one live readout below subscribes to it on its own.
function readPlayheadMs(): number {
  return useAppStore.getState().currentTime;
}

function RetakePlayheadReadout({
  clipStartMs,
  clipDurationMs,
}: {
  clipStartMs: number;
  clipDurationMs: number;
}) {
  const currentTime = useAppStore((state) => state.currentTime);
  const playheadMs = Math.max(0, Math.min(clipDurationMs, currentTime - clipStartMs));
  return <span className="data-mono text-text-muted">{formatSeconds(playheadMs)}s</span>;
}

export function TimelineClipInspector({
  className,
  onOpenExportDialog,
  exportDisabled = false,
  exportScopeLabel = 'Full Sequence',
}: TimelineClipInspectorProps) {
  const {
    activeTimelineClipId,
    activeTimelineSequenceId,
    activeTimelineRetakeRangeId,
    activeTimelineRetakeTakeId,
    projects,
    timelineClips,
    timelineTracks,
    timelineSequences,
    mediaAssets,
    clipRetakeTakes,
    clipGenerationBindings,
    seekTo,
    setActiveTimelineRetakeRange,
    setActiveTimelineRetakeTake,
    acceptClipRetakeTake,
    rejectClipRetakeTake,
    deleteClipRetakeTake,
    revertClipRetakeRange,
    moveTimelineClip,
    trimTimelineClip,
    splitTimelineClip,
    duplicateTimelineClip,
    deleteTimelineClip,
    updateTimelineClipRetakeRange,
    deleteTimelineClipRetakeRange,
    updateTimelineClip,
    setTimelineClipTransition,
  } = useAppStore(
    useShallow((state) => ({
      activeTimelineClipId: state.activeTimelineClipId,
      activeTimelineSequenceId: state.activeTimelineSequenceId,
      activeTimelineRetakeRangeId: state.activeTimelineRetakeRangeId,
      activeTimelineRetakeTakeId: state.activeTimelineRetakeTakeId,
      projects: state.projects,
      timelineClips: state.timelineClips,
      timelineTracks: state.timelineTracks,
      timelineSequences: state.timelineSequences,
      mediaAssets: state.mediaAssets,
      clipRetakeTakes: state.clipRetakeTakes,
      clipGenerationBindings: state.clipGenerationBindings,
      seekTo: state.seekTo,
      setActiveTimelineRetakeRange: state.setActiveTimelineRetakeRange,
      setActiveTimelineRetakeTake: state.setActiveTimelineRetakeTake,
      acceptClipRetakeTake: state.acceptClipRetakeTake,
      rejectClipRetakeTake: state.rejectClipRetakeTake,
      deleteClipRetakeTake: state.deleteClipRetakeTake,
      revertClipRetakeRange: state.revertClipRetakeRange,
      moveTimelineClip: state.moveTimelineClip,
      trimTimelineClip: state.trimTimelineClip,
      splitTimelineClip: state.splitTimelineClip,
      duplicateTimelineClip: state.duplicateTimelineClip,
      deleteTimelineClip: state.deleteTimelineClip,
      updateTimelineClipRetakeRange: state.updateTimelineClipRetakeRange,
      deleteTimelineClipRetakeRange: state.deleteTimelineClipRetakeRange,
      updateTimelineClip: state.updateTimelineClip,
      setTimelineClipTransition: state.setTimelineClipTransition,
    })),
  );

  const clip = activeTimelineClipId
    ? timelineClips.find((item) => item.id === activeTimelineClipId) ?? null
    : null;
  const track = clip
    ? timelineTracks.find((item) => item.id === clip.trackId) ?? null
    : null;
  const sequence = track
    ? timelineSequences.find((item) => item.id === track.sequenceId) ?? null
    : activeTimelineSequenceId
      ? timelineSequences.find((item) => item.id === activeTimelineSequenceId) ?? null
      : null;
  const mediaAsset = clip
    ? mediaAssets.find((item) => item.id === clip.mediaAssetId) ?? null
    : null;
  const generationBinding = clip?.generationBindingId
    ? clipGenerationBindings.find((item) => item.id === clip.generationBindingId) ?? null
    : null;
  const project = useMemo(
    () => (sequence ? projects.find((item) => item.id === sequence.projectId) ?? null : null),
    [projects, sequence],
  );
  const sourceScene = useMemo(
    () => (project && clip?.sceneId ? project.scenes.find((item) => item.id === clip.sceneId) ?? null : null),
    [clip?.sceneId, project],
  );
  const storyboardBeatMarkers = useMemo(
    () =>
      [...(clip?.storyboardBeatMarkers ?? [])].sort(
        (left, right) => left.relativeStartMs - right.relativeStartMs,
      ),
    [clip?.storyboardBeatMarkers],
  );
  const sequenceTracks = useMemo(
    () =>
      sequence
        ? timelineTracks
            .filter((item) => item.sequenceId === sequence.id)
            .sort((left, right) => left.orderIndex - right.orderIndex)
        : [],
    [sequence, timelineTracks],
  );
  const retakeRanges = useMemo(
    () => [...(clip?.retakeRanges ?? [])].sort((left, right) => left.startMs - right.startMs),
    [clip?.retakeRanges],
  );
  const selectedRetakeRange = useMemo(
    () =>
      retakeRanges.find((item) => item.id === activeTimelineRetakeRangeId) ??
      retakeRanges[0] ??
      null,
    [activeTimelineRetakeRangeId, retakeRanges],
  );
  const retakeTakesForClip = useMemo(
    () => (clip ? clipRetakeTakes.filter((item) => item.clipId === clip.id) : []),
    [clip, clipRetakeTakes],
  );
  const selectedRetakeTakes = useMemo(
    () =>
      selectedRetakeRange
        ? sortRetakeTakesByCreatedAt(
            retakeTakesForClip.filter((item) => item.retakeRangeId === selectedRetakeRange.id),
          )
        : [],
    [retakeTakesForClip, selectedRetakeRange],
  );
  const selectedRetakeTake = useMemo(
    () =>
      selectedRetakeTakes.find((item) => item.id === activeTimelineRetakeTakeId) ??
      selectedRetakeTakes[0] ??
      null,
    [activeTimelineRetakeTakeId, selectedRetakeTakes],
  );
  const [aiActionError, setAiActionError] = useState<string | null>(null);
  const [aiActionNotices, setAiActionNotices] = useState<string[]>([]);
  const [routeChoice, setRouteChoice] = useState<
    { clipId: string; operation: AiOperation; providers: OffDeviceProvider[]; localModel: string } | null
  >(null);
  const [takeDeleteTargetId, setTakeDeleteTargetId] = useState<string | null>(null);
  const [clipDeleteTargetId, setClipDeleteTargetId] = useState<string | null>(null);

  if (!clip || !track || !sequence) {
    return (
      <aside
        className={cn(
          'w-[320px] border-l border-border bg-elevated/70 p-4 flex flex-col justify-center',
          className,
        )}
        data-testid="timeline-clip-inspector-empty"
      >
        <h2 className="type-section">Clip Inspector</h2>
        <p className="mt-1 type-caption">
          Select a clip to edit timing, transitions, and track placement.
        </p>
      </aside>
    );
  }

  const frameStepMs = Math.max(1, Math.round(1000 / Math.max(1, sequence.fps)));
  const isAudioClip = mediaAsset?.type === 'audio' || track.kind === 'audio';
  const isVideoClip = mediaAsset?.type === 'video';
  const isAiBusy =
    generationBinding?.lastRunSummary?.status === 'queued' ||
    generationBinding?.lastRunSummary?.status === 'running';
  const isRetakeBusy = selectedRetakeTakes.some(
    (take) => take.status === 'queued' || take.status === 'rendering',
  );
  const canGenerateRetake =
    isVideoClip &&
    Boolean(selectedRetakeRange) &&
    generationBinding?.generationType === 'video' &&
    !isAiBusy &&
    !isRetakeBusy;
  const isStoryboardPlaceholder = isStoryboardPlaceholderAsset(mediaAsset);
  const lastRunLabel =
    generationBinding?.lastRunSummary?.status === 'complete'
      ? 'Last run complete'
      : generationBinding?.lastRunSummary?.status === 'failed'
        ? 'Last run failed'
        : generationBinding?.lastRunSummary?.status === 'running'
          ? 'Generation running'
          : generationBinding?.lastRunSummary?.status === 'queued'
            ? 'Queued for generation'
            : 'No AI binding yet';
  const boundLoras = generationBinding?.settings.loras;
  const boundLoraCount = Array.isArray(boundLoras) ? boundLoras.length : 0;
  const canExtendShot = generationBinding?.generationType === 'video';
  const retakeStatusMessage = !isVideoClip
    ? 'Retakes are only available for video clips.'
    : selectedRetakeRange
      ? `Range ${formatRetakeRangeLabel(selectedRetakeRange.startMs, selectedRetakeRange.endMs)}`
      : 'No retake range selected yet. Use the timeline toolbar to mark retake in and out.';

  const handleRetakeRangeTimeChange = (
    edge: 'startMs' | 'endMs',
    value: string,
  ) => {
    if (!selectedRetakeRange) {
      return;
    }

    const parsedValue = parseSeconds(
      value,
      edge === 'startMs' ? selectedRetakeRange.startMs : selectedRetakeRange.endMs,
    );
    updateTimelineClipRetakeRange(clip.id, selectedRetakeRange.id, {
      [edge]: parsedValue,
    });
  };

  const handleAiAction = async (
    operation: AiOperation,
    /** Where to run a clip made on a provider the account no longer uses. */
    destination?: { providerOverride: OffDeviceProvider } | { model: string },
  ) => {
    setAiActionError(null);
    setAiActionNotices([]);
    setRouteChoice(null);

    if (operation === 'retake' && !selectedRetakeRange) {
      setAiActionError('Select a retake range before generating a candidate.');
      return;
    }

    try {
      const result = await runTimelineClipGeneration({
        operation,
        clipId: clip.id,
        retakeRangeId: operation === 'retake' ? selectedRetakeRange?.id : undefined,
        ...(destination ? { input: destination } : {}),
      });
      setAiActionNotices(result.notices);
    } catch (error) {
      if (error instanceof ClipRouteChoiceError) {
        setRouteChoice({ clipId: clip.id, operation, providers: error.providers, localModel: error.localModel });
        return;
      }
      const message = error instanceof Error ? error.message : 'Timeline AI action failed.';
      setAiActionError(message);
    }
  };

  return (
    <aside
      className={cn('w-[320px] border-l border-border bg-elevated/70 p-4 overflow-y-auto', className)}
      data-testid="timeline-clip-inspector"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="type-section">Clip Inspector</h2>
          <p
            className="mt-1 truncate type-caption"
            title={`${mediaAsset?.name ?? clip.label} on ${track.name}`}
          >
            {mediaAsset?.name ?? clip.label} on {track.name}
          </p>
        </div>
        <span className="flex-shrink-0 rounded-full border border-border bg-elevated px-2 py-1 mono-label text-text-muted">
          {mediaAsset?.type ?? track.kind}
        </span>
      </div>

      {clip.storyboardDerived ? (
        <section
          className={SECTION_CLASS}
          data-testid="timeline-inspector-storyboard-context"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="type-section">Storyboard Context</h3>
              <p className="mt-1 truncate text-text-body" title={sourceScene?.name ?? 'Derived storyboard scene'}>
                {sourceScene?.name ?? 'Derived storyboard scene'}
              </p>
            </div>
            <span className="flex-shrink-0 rounded-full border border-border bg-surface px-2 py-1 mono-label text-text-muted">
              Derived
            </span>
          </div>

          {isStoryboardPlaceholder ? (
            <p
              className="mt-3 flex items-start gap-2 type-caption"
              data-testid="timeline-inspector-placeholder"
            >
              <Led color="cue" className="mt-1.5" />
              <span>
                This clip still uses storyboard placeholder media. Generate or attach a source asset to replace it.
              </span>
            </p>
          ) : null}

          {storyboardBeatMarkers.length > 0 ? (
            <div className="mt-3 divide-y divide-border rounded-md border border-border">
              {storyboardBeatMarkers.map((marker) => (
                <div
                  key={marker.id}
                  className="flex items-start justify-between gap-3 px-3 py-2"
                  data-testid={`timeline-inspector-beat-${marker.id}`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-text-primary" title={marker.label}>{marker.label}</p>
                    {marker.notes ? (
                      <p className="mt-1 line-clamp-2 type-caption" title={marker.notes}>{marker.notes}</p>
                    ) : null}
                  </div>
                  <div className="flex-shrink-0 text-right">
                    <p className="data-mono text-text-primary">
                      {formatSeconds(marker.relativeStartMs)}s
                    </p>
                    <p className="mt-1 data-mono text-text-muted">
                      {marker.durationMs ? `${formatSeconds(marker.durationMs)}s beat` : 'Open beat'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 type-caption">
              No shot beats came with this storyboard clip.
            </p>
          )}
        </section>
      ) : null}

      <section className={SECTION_CLASS}>
        <div className="space-y-3">
          <label htmlFor="timeline-clip-label" className="block">
            <span className={FIELD_LABEL_CLASS}>Label</span>
            <input
              id="timeline-clip-label"
              data-testid="timeline-clip-label-input"
              className={FIELD_INPUT_CLASS}
              value={clip.label}
              onChange={(event) => updateTimelineClip(clip.id, { label: event.target.value })}
            />
          </label>

          <label htmlFor="timeline-clip-track" className="block">
            <span className={FIELD_LABEL_CLASS}>Track</span>
            <select
              id="timeline-clip-track"
              data-testid="timeline-clip-track-select"
              className={FIELD_INPUT_CLASS}
              value={clip.trackId}
              onChange={(event) => moveTimelineClip(clip.id, { trackId: event.target.value })}
            >
              {sequenceTracks.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label htmlFor="timeline-clip-start" className="block">
            <span className={FIELD_LABEL_CLASS}>Start</span>
            <input
              id="timeline-clip-start"
              data-testid="timeline-clip-start-input"
              type="number"
              min={0}
              step="0.1"
              className={NUMBER_INPUT_CLASS}
              value={formatSeconds(clip.startMs)}
              onChange={(event) =>
                moveTimelineClip(clip.id, { startMs: parseSeconds(event.target.value, clip.startMs) })
              }
            />
          </label>

          <label htmlFor="timeline-clip-duration" className="block">
            <span className={FIELD_LABEL_CLASS}>Duration</span>
            <input
              id="timeline-clip-duration"
              type="number"
              min={0.1}
              step="0.1"
              className={NUMBER_INPUT_CLASS}
              value={formatSeconds(clip.durationMs)}
              onChange={(event) =>
                trimTimelineClip(clip.id, {
                  endMs: clip.startMs + parseSeconds(event.target.value, clip.durationMs),
                })
              }
            />
          </label>
        </div>
      </section>

      <section className={SECTION_CLASS}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="type-section">Source Window</h3>
          <span className="data-mono text-text-primary">
            {formatSeconds(clip.sourceInMs)}s to {formatSeconds(clip.sourceOutMs)}s
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="secondary"
            size="xs"
            aria-label="Trim start to playhead"
            title="Trim start to playhead"
            onClick={() => trimTimelineClip(clip.id, { startMs: readPlayheadMs() })}
          >
            Trim start
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            aria-label="Trim end to playhead"
            title="Trim end to playhead"
            onClick={() => trimTimelineClip(clip.id, { endMs: readPlayheadMs() })}
          >
            Trim end
          </Button>
        </div>
      </section>

      <section className={SECTION_CLASS}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="type-section">Movement</h3>
          <span className="data-mono text-text-muted">{sequence.fps} fps snap</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => moveTimelineClip(clip.id, { startMs: clip.startMs - frameStepMs })}
          >
            Earlier
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => moveTimelineClip(clip.id, { startMs: clip.startMs + frameStepMs })}
          >
            Later
          </Button>
        </div>
        <p className="mt-2 type-caption">
          Moves and trims stay ripple-safe and snap to nearby edit points.
        </p>
      </section>

      {isAudioClip ? (
        <section className={SECTION_CLASS} data-testid="timeline-audio-controls">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="type-section">Audio Clip</h3>
              <p className="mt-1 type-caption">Gain, fades and edit boundaries.</p>
            </div>
            <span className="flex-shrink-0 rounded-full border border-border bg-surface px-2 py-1 mono-label text-text-muted">
              Audio
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="block">
              <span className={FIELD_LABEL_CLASS}>Gain</span>
              <input
                data-testid="timeline-audio-gain-input"
                type="number"
                min={0}
                max={200}
                step={5}
                className={NUMBER_INPUT_CLASS}
                value={Math.round(clip.gain * 100)}
                onChange={(event) =>
                  updateTimelineClip(clip.id, {
                    gain: Number.parseFloat(event.target.value || '100') / 100,
                  })
                }
              />
            </label>
            <label className="block">
              <span className={FIELD_LABEL_CLASS}>Fade In</span>
              <input
                data-testid="timeline-audio-fade-in-input"
                type="number"
                min={0}
                step={50}
                className={NUMBER_INPUT_CLASS}
                value={clip.fadeInMs}
                onChange={(event) =>
                  updateTimelineClip(clip.id, {
                    fadeInMs: Number.parseInt(event.target.value || '0', 10),
                  })
                }
              />
            </label>
            <label className="block">
              <span className={FIELD_LABEL_CLASS}>Fade Out</span>
              <input
                data-testid="timeline-audio-fade-out-input"
                type="number"
                min={0}
                step={50}
                className={NUMBER_INPUT_CLASS}
                value={clip.fadeOutMs}
                onChange={(event) =>
                  updateTimelineClip(clip.id, {
                    fadeOutMs: Number.parseInt(event.target.value || '0', 10),
                  })
                }
              />
            </label>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" size="xs" onClick={() => seekTo(clip.startMs)}>
              Playhead To In
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => seekTo(clip.startMs + clip.durationMs)}
            >
              Playhead To Out
            </Button>
          </div>
        </section>
      ) : (
        <section className={SECTION_CLASS}>
          <h3 className="type-section">Transitions</h3>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label className="block">
                <span className={FIELD_LABEL_CLASS}>In Type</span>
                <select
                  id="timeline-transition-in-type"
                  data-testid="timeline-transition-in-type-select"
                  className={FIELD_INPUT_CLASS}
                  value={clip.transitionIn?.type ?? ''}
                  onChange={(event) =>
                    setTimelineClipTransition(
                      clip.id,
                      'in',
                      event.target.value
                        ? {
                            type: event.target.value as TimelineTransitionType,
                            durationMs: clip.transitionIn?.durationMs ?? 300,
                          }
                        : null,
                    )
                  }
                >
                  <option value="">None</option>
                  {TRANSITION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <input
                id="timeline-transition-in-duration"
                aria-label="Transition in duration"
                data-testid="timeline-transition-in-duration-input"
                type="number"
                min={50}
                step={50}
                className={cn(NUMBER_INPUT_CLASS, 'mt-2')}
                value={clip.transitionIn?.durationMs ?? 300}
                onChange={(event) =>
                  setTimelineClipTransition(
                    clip.id,
                    'in',
                    clip.transitionIn
                      ? {
                          ...clip.transitionIn,
                          durationMs: Number.parseInt(event.target.value || '300', 10),
                        }
                      : {
                          type: 'fade',
                          durationMs: Number.parseInt(event.target.value || '300', 10),
                        },
                  )
                }
              />
            </div>
            <div>
              <label className="block">
                <span className={FIELD_LABEL_CLASS}>Out Type</span>
                <select
                  id="timeline-transition-out-type"
                  className={FIELD_INPUT_CLASS}
                  value={clip.transitionOut?.type ?? ''}
                  onChange={(event) =>
                    setTimelineClipTransition(
                      clip.id,
                      'out',
                      event.target.value
                        ? {
                            type: event.target.value as TimelineTransitionType,
                            durationMs: clip.transitionOut?.durationMs ?? 300,
                          }
                        : null,
                    )
                  }
                >
                  <option value="">None</option>
                  {TRANSITION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <input
                id="timeline-transition-out-duration"
                aria-label="Transition out duration"
                type="number"
                min={50}
                step={50}
                className={cn(NUMBER_INPUT_CLASS, 'mt-2')}
                value={clip.transitionOut?.durationMs ?? 300}
                onChange={(event) =>
                  setTimelineClipTransition(
                    clip.id,
                    'out',
                    clip.transitionOut
                      ? {
                          ...clip.transitionOut,
                          durationMs: Number.parseInt(event.target.value || '300', 10),
                        }
                      : {
                          type: 'fade',
                          durationMs: Number.parseInt(event.target.value || '300', 10),
                        },
                  )
                }
              />
            </div>
          </div>
        </section>
      )}

      <section className={SECTION_CLASS} data-testid="timeline-retake-controls">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="type-section">Retake Ranges</h3>
            <p className="mt-1 type-caption">{retakeStatusMessage}</p>
          </div>
          <span
            className={cn(
              'flex-shrink-0 rounded-full border px-2 py-1 mono-label',
              isVideoClip
                ? 'border-accent-primary/30 bg-accent-primary-muted text-accent-primary'
                : 'border-border bg-surface text-text-muted',
            )}
          >
            {isVideoClip ? `${retakeRanges.length} range${retakeRanges.length === 1 ? '' : 's'}` : 'Blocked'}
          </span>
        </div>

        {!isVideoClip ? (
          <p className="mt-3 type-caption" data-testid="timeline-retake-blocked">
            Select a generated or imported video clip to author a retake range.
          </p>
        ) : (
          <>
            {retakeRanges.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {retakeRanges.map((range) => (
                  <button
                    key={range.id}
                    type="button"
                    data-testid={`timeline-retake-range-${range.id}`}
                    aria-pressed={selectedRetakeRange?.id === range.id}
                    onClick={() => {
                      setActiveTimelineRetakeRange(range.id);
                      const preferredTakeId =
                        range.acceptedTakeId ??
                        sortRetakeTakesByCreatedAt(
                          retakeTakesForClip.filter((item) => item.retakeRangeId === range.id),
                        ).find((item) => item.status !== 'rejected')?.id ??
                        null;
                      setActiveTimelineRetakeTake(preferredTakeId);
                    }}
                    className={cn(
                      'rounded-full border px-3 py-1.5 data-mono transition',
                      getRetakeStatusClasses(range.status),
                      selectedRetakeRange?.id === range.id ? 'shadow-[0_0_0_1px_var(--color-sheen-edge)]' : '',
                    )}
                  >
                    {formatRetakeRangeLabel(range.startMs, range.endMs)}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 type-caption" data-testid="timeline-retake-empty">
                No retake ranges yet. Mark <span className="text-text-body">Retake In</span> and{' '}
                <span className="text-text-body">Retake Out</span> in the timeline toolbar, then create the range.
              </p>
            )}

            {selectedRetakeRange ? (
              <div
                className="mt-3 rounded-md border border-border px-3 py-3"
                data-testid="timeline-retake-range-editor"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="mono-label text-text-muted">Selected Range</p>
                    <p className="mt-1 data-mono text-text-primary">
                      {formatRetakeRangeLabel(selectedRetakeRange.startMs, selectedRetakeRange.endMs)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'flex-shrink-0 rounded-full border px-2 py-1 mono-label',
                      getRetakeStatusClasses(selectedRetakeRange.status),
                    )}
                  >
                    {selectedRetakeRange.status}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className={FIELD_LABEL_CLASS}>Retake In</span>
                    <input
                      data-testid="timeline-retake-start-input"
                      type="number"
                      min={0}
                      step="0.1"
                      className={NUMBER_INPUT_CLASS}
                      value={formatSeconds(selectedRetakeRange.startMs)}
                      onChange={(event) => handleRetakeRangeTimeChange('startMs', event.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className={FIELD_LABEL_CLASS}>Retake Out</span>
                    <input
                      data-testid="timeline-retake-end-input"
                      type="number"
                      min={0}
                      step="0.1"
                      className={NUMBER_INPUT_CLASS}
                      value={formatSeconds(selectedRetakeRange.endMs)}
                      onChange={(event) => handleRetakeRangeTimeChange('endMs', event.target.value)}
                    />
                  </label>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => seekTo(clip.startMs + selectedRetakeRange.startMs)}
                  >
                    Playhead To In
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => seekTo(clip.startMs + selectedRetakeRange.endMs)}
                  >
                    Playhead To Out
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="xs"
                    data-testid="timeline-retake-delete-range"
                    onClick={() => deleteTimelineClipRetakeRange(clip.id, selectedRetakeRange.id)}
                  >
                    Clear Range
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="mt-3 rounded-md border border-border px-3 py-3" data-testid="timeline-retake-candidates">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="mono-label text-text-muted">Candidate Takes</p>
                  <p className="mt-1 text-text-primary">
                    {selectedRetakeRange ? `${selectedRetakeTakes.length} candidate take${selectedRetakeTakes.length === 1 ? '' : 's'}` : 'Select a range'}
                  </p>
                </div>
                {selectedRetakeRange ? (
                  <RetakePlayheadReadout clipStartMs={clip.startMs} clipDurationMs={clip.durationMs} />
                ) : null}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                fullWidth
                className="mt-3"
                data-testid="timeline-retake-generate"
                disabled={!canGenerateRetake}
                onClick={() => void handleAiAction('retake')}
              >
                Generate Retake
              </Button>

              {selectedRetakeRange ? (
                selectedRetakeTakes.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    {selectedRetakeTakes.map((take) => (
                      <button
                        key={take.id}
                        type="button"
                        data-testid={`timeline-retake-take-${take.id}`}
                        aria-pressed={selectedRetakeTake?.id === take.id}
                        onClick={() => setActiveTimelineRetakeTake(take.id)}
                        className={cn(
                          'w-full rounded-md border px-3 py-2 text-left transition',
                          selectedRetakeTake?.id === take.id
                            ? 'border-accent-primary bg-accent-primary-muted/50'
                            : 'border-border bg-canvas hover:bg-elevated',
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p
                              className="truncate text-text-primary"
                              title={take.mediaAssetId ? `Take ${take.mediaAssetId}` : 'Pending retake take'}
                            >
                              {take.mediaAssetId ? `Take ${take.mediaAssetId}` : 'Pending retake take'}
                            </p>
                            <p className="mt-1 line-clamp-2 type-caption" title={take.prompt || undefined}>
                              {take.prompt ? take.prompt : 'No prompt override yet.'}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'flex-shrink-0 rounded-full border px-2 py-1 mono-label',
                              take.status === 'accepted'
                                ? 'border-status-success-border bg-status-success-muted text-status-success'
                                : take.status === 'candidate'
                                  ? 'border-accent-primary/30 bg-accent-primary-muted text-accent-primary'
                                  : take.status === 'queued' || take.status === 'rendering'
                                    ? 'border-status-warning-border bg-status-warning-muted text-status-warning'
                                    : 'border-border bg-surface text-text-muted',
                            )}
                          >
                            {take.status}
                          </span>
                        </div>
                      </button>
                    ))}
                    {selectedRetakeTake ? (
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="xs"
                          data-testid="timeline-retake-inspector-accept"
                          disabled={!selectedRetakeTake.mediaAssetId || selectedRetakeTake.status === 'accepted'}
                          onClick={() => acceptClipRetakeTake(selectedRetakeTake.id)}
                        >
                          Accept
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          data-testid="timeline-retake-inspector-reject"
                          disabled={selectedRetakeTake.status === 'rejected'}
                          onClick={() => rejectClipRetakeTake(selectedRetakeTake.id)}
                        >
                          Reject
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          data-testid="timeline-retake-inspector-revert"
                          disabled={!selectedRetakeRange.acceptedTakeId}
                          onClick={() => revertClipRetakeRange(clip.id, selectedRetakeRange.id)}
                        >
                          Revert
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="xs"
                          data-testid="timeline-retake-inspector-delete"
                          disabled={
                            selectedRetakeTake.status === 'accepted' ||
                            selectedRetakeTake.status === 'queued' ||
                            selectedRetakeTake.status === 'rendering'
                          }
                          title={
                            selectedRetakeTake.status === 'accepted'
                              ? 'Revert the range before deleting the accepted take'
                              : selectedRetakeTake.status === 'queued' || selectedRetakeTake.status === 'rendering'
                                ? 'Wait for the take to finish rendering before deleting it'
                                : 'Delete this take'
                          }
                          aria-label="Delete take"
                          onClick={() => setTakeDeleteTargetId(selectedRetakeTake.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-3 type-caption">
                    No candidate retakes yet. Use <span className="text-text-body">Generate Retake</span> once the range is selected.
                  </p>
                )
              ) : (
                <p className="mt-3 type-caption">
                  Select a retake range to review its candidates and approval state.
                </p>
              )}
            </div>
          </>
        )}
      </section>

      {!isAudioClip ? (
        <section className={SECTION_CLASS} data-testid="timeline-ai-actions">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="type-section">AI Clip Actions</h3>
              <p className="mt-1 type-caption">{lastRunLabel}</p>
            </div>
            {generationBinding ? (
              <span className="flex-shrink-0 rounded-full border border-border bg-surface px-2 py-1 mono-label text-text-muted">
                {generationBinding.generationType}
              </span>
            ) : null}
          </div>

          {generationBinding ? (
            <>
              <dl className="mt-3 space-y-1">
                <dt className="mono-label text-text-muted">Binding</dt>
                <dd className="truncate data-mono text-text-primary" title={generationBinding.model}>
                  {generationBinding.model}
                </dd>
                <dd className="line-clamp-2 type-caption" title={generationBinding.prompt || undefined}>
                  {generationBinding.prompt || 'No prompt recorded.'}
                </dd>
                <dd className="data-mono text-text-muted">
                  {generationBinding.referenceSetIds.length} reference set
                  {generationBinding.referenceSetIds.length === 1 ? '' : 's'}, {generationBinding.variantIds.length}{' '}
                  variant{generationBinding.variantIds.length === 1 ? '' : 's'}
                  {boundLoraCount > 0 ? `, ${boundLoraCount} LoRA${boundLoraCount === 1 ? '' : 's'}` : null}
                </dd>
              </dl>

              <div className="mt-3 grid grid-cols-1 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="timeline-ai-regenerate"
                  disabled={isAiBusy}
                  onClick={() => void handleAiAction('regenerate')}
                >
                  Regenerate In Place
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="timeline-ai-variant"
                  disabled={isAiBusy}
                  onClick={() => void handleAiAction('variant')}
                >
                  Create Variant
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="timeline-ai-extend"
                  disabled={!canExtendShot || isAiBusy}
                  onClick={() => void handleAiAction('extend')}
                >
                  Extend Shot
                </Button>
              </div>

              {routeChoice?.clipId === clip.id ? (
                <div className="mt-3" data-testid="timeline-ai-route-choice">
                  <p role="alert" className="type-caption">
                    This clip was made on{' '}
                    {routeChoice.providers.length === 1 ? PROVIDER_NAMES[routeChoice.providers[0]] : 'a hosted provider'}, and
                    your account now runs locally. Run it{' '}
                    {routeChoice.providers.length > 0 ? 'there again, or locally' : 'locally'} with {routeChoice.localModel}.
                  </p>
                  <div className="mt-2 grid grid-cols-1 gap-2">
                    {routeChoice.providers.map((provider) => (
                      <Button
                        key={provider}
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleAiAction(routeChoice.operation, { providerOverride: provider })}
                      >
                        Run on {PROVIDER_NAMES[provider]}
                      </Button>
                    ))}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleAiAction(routeChoice.operation, { model: routeChoice.localModel })}
                    >
                      Run Locally
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setRouteChoice(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}
              {aiActionError ? (
                <p className="mt-3 flex items-start gap-2 type-caption">
                  <Led color="rec" className="mt-1.5" />
                  <span className="text-status-error">{aiActionError}</span>
                </p>
              ) : null}
              {aiActionNotices.map((notice) => (
                <p key={notice} className="mt-3 type-caption">{notice}</p>
              ))}
            </>
          ) : (
            <p className="mt-3 type-caption">
              Generate from the main panel to bind a clip to a model. Regenerate, variant and extend actions then appear here.
            </p>
          )}
        </section>
      ) : null}

      <section className={SECTION_CLASS} data-testid="timeline-export-actions">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="type-section">Sequence Export</h3>
            <p className="mt-1 text-text-body">{exportScopeLabel}</p>
          </div>
          <span className="flex-shrink-0 rounded-full border border-border bg-surface px-2 py-1 mono-label text-text-muted">
            MP4
          </span>
        </div>
        <p className="mt-2 type-caption">
          {sequence.playRange
            ? 'Renders the in and out range exactly as the timeline preview plays it.'
            : 'Renders the full sequence exactly as the timeline preview plays it.'}
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          fullWidth
          className="mt-3"
          data-testid="timeline-inspector-export"
          disabled={exportDisabled}
          onClick={onOpenExportDialog}
        >
          Export MP4
        </Button>
      </section>

      <section className={cn(SECTION_CLASS, 'grid grid-cols-2 gap-2')}>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          data-testid="timeline-inspector-split"
          onClick={() => splitTimelineClip(clip.id, readPlayheadMs())}
        >
          Split
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          data-testid="timeline-inspector-duplicate"
          onClick={() => duplicateTimelineClip(clip.id)}
        >
          Duplicate
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => moveTimelineClip(clip.id, { startMs: readPlayheadMs() })}
        >
          Move To Playhead
        </Button>
        <Button
          type="button"
          variant="danger"
          size="xs"
          onClick={() => setClipDeleteTargetId(clip.id)}
          disabled={Boolean(track.locked)}
          title={track.locked ? 'Unlock the track to delete the clip' : undefined}
          aria-haspopup="dialog"
        >
          Delete
        </Button>
      </section>

      {/* Same confirm as the Timeline toolbar's Delete clip. */}
      <ConfirmDialog
        open={clipDeleteTargetId !== null}
        title="Delete Clip"
        message="Delete the selected clip from the timeline? This keeps the media asset but removes the clip edit."
        confirmLabel="Delete Clip"
        variant="danger"
        onConfirm={() => {
          if (clipDeleteTargetId) {
            deleteTimelineClip(clipDeleteTargetId);
          }
          setClipDeleteTargetId(null);
        }}
        onCancel={() => setClipDeleteTargetId(null)}
      />
      <ConfirmDialog
        open={takeDeleteTargetId !== null}
        title="Delete Retake Take"
        message="Remove this candidate take from the retake range? The generated media stays in the library."
        confirmLabel="Delete Take"
        variant="danger"
        onConfirm={() => {
          if (takeDeleteTargetId) {
            deleteClipRetakeTake(takeDeleteTargetId);
          }
          setTakeDeleteTargetId(null);
        }}
        onCancel={() => setTakeDeleteTargetId(null)}
      />
    </aside>
  );
}
