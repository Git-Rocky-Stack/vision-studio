import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';

import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';
import { isEditableTarget, ownsNavigationKeys } from '@/utils/isEditableTarget';
import { trackFocusModality, type FocusModalityTracker } from '@/utils/focusModality';
import { isWorkspaceShortcutBlocked } from '@/utils/modalGuard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DisclosureState } from '@/components/ui/DisclosureState';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { StoryboardPlayback } from '@/components/timeline/StoryboardPlayback';
import { AnimationTrackEditor } from '@/components/timeline/AnimationTrackEditor';
import { TimelineClipInspector } from '@/components/timeline/TimelineClipInspector';
import { TimelineExportDialog } from '@/components/timeline/TimelineExportDialog';
import type { MediaAsset } from '@/types/media';
import type {
  TimelineClip,
  TimelineClipRetakeRange,
  TimelinePlayRange,
  TimelineTrack,
} from '@/types/timeline';
import type { Scene } from '@/types/project';
import { fieldClass } from '@/components/ui/field';
import { needsMediaDuration, withMediaDuration } from '@/features/media/mediaDuration';
import { formatTimecode } from '@/features/timeline/timecode';

/** Shared fallback, so a project-less timeline keeps a stable scenes reference. */
const EMPTY_SCENES: Scene[] = [];

const RULER_HEIGHT = 32;
const TRACK_HEIGHT = 68;
const COLLAPSED_HEIGHT = 40;
const EXPANDED_HEIGHT = 384;
/** The canvas-mode tool row under the lanes, then the track list and inspector. */
const DECK_PANES_HEIGHT = 120;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;
const DEFAULT_IMAGE_CLIP_DURATION_MS = 2000;
const DEFAULT_VIDEO_CLIP_DURATION_MS = 5000;
const DEFAULT_AUDIO_CLIP_DURATION_MS = 5000;
/**
 * A word button in a timeline toolbar: the compact toolbar size, the mono
 * instrument label, no box until hovered. Every transport, clip, range and
 * track control uses it, so the whole timeline reads as one instrument.
 */
const TOOL_BUTTON_CLASS =
  'mono-label inline-flex h-7 flex-none items-center justify-center whitespace-nowrap rounded-md px-1.5 text-text-body transition hover:bg-elevated hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-body';
const TOOL_BUTTON_DANGER_CLASS = cn(
  TOOL_BUTTON_CLASS,
  'hover:bg-status-error-muted hover:text-status-error',
);
/** Sequence frame rates offered for the timeline (film, PAL, NTSC-int, HFR). */
const SEQUENCE_FPS_OPTIONS: readonly number[] = [12, 15, 24, 25, 30, 48, 50, 60];
const TIMELINE_SELECT_CLASS = fieldClass('compact', 'flex-none');
const TIMELINE_MODES = [
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'animation', label: 'Animation' },
  { id: 'canvas', label: 'Clips' },
] as const;

interface TimelineRetakeDraftRange {
  clipId: string;
  startMs: number | null;
  endMs: number | null;
}

function formatSecondsLabel(timeMs: number) {
  return `${(timeMs / 1000).toFixed(timeMs % 1000 === 0 ? 0 : 1)}s`;
}

function formatRetakeRangeLabel(startMs: number, endMs: number) {
  return `${formatSecondsLabel(startMs)} to ${formatSecondsLabel(endMs)}`;
}

function clampClipRelativeTime(timeMs: number, clip: TimelineClip) {
  return Math.max(0, Math.min(clip.durationMs, Math.round(timeMs - clip.startMs)));
}

function getRetakeRangeTone(status: TimelineClipRetakeRange['status']) {
  switch (status) {
    case 'accepted':
      return {
        badge: 'border-status-success-border bg-status-success-muted text-status-success',
        overlay: 'border-status-success/70 bg-status-success/20',
      };
    case 'candidate':
      return {
        badge: 'border-accent-primary/40 bg-accent-primary-muted text-accent-primary',
        overlay: 'border-accent-primary/70 bg-accent-primary/18',
      };
    case 'queued':
    case 'rendering':
      return {
        badge: 'border-status-warning-border bg-status-warning-muted text-status-warning',
        overlay: 'border-status-warning/70 bg-status-warning/18',
      };
    default:
      return {
        badge: 'border-border bg-canvas/80 text-text-muted',
        overlay: 'border-border bg-canvas/70',
      };
  }
}

function getTrackKindForMediaAsset(asset: MediaAsset) {
  if (asset.type === 'video') {
    return 'video';
  }

  if (asset.type === 'audio') {
    return 'audio';
  }

  return 'image';
}

function getClipDurationForAsset(asset: MediaAsset) {
  return asset.durationMs ?? (
    asset.type === 'video'
      ? DEFAULT_VIDEO_CLIP_DURATION_MS
      : asset.type === 'audio'
        ? DEFAULT_AUDIO_CLIP_DURATION_MS
        : DEFAULT_IMAGE_CLIP_DURATION_MS
  );
}

function isStoryboardPlaceholderAsset(asset: MediaAsset | null | undefined) {
  return asset?.metadata?.storyboardPlaceholder === true;
}

function buildTimelineTicks(totalDurationMs: number, zoom: number) {
  const stepMs =
    zoom >= 3 ? 250 : zoom >= 2 ? 500 : zoom >= 1.5 ? 1000 : 2000;
  const ticks: Array<{ timeMs: number; major: boolean; label: string | null }> = [];

  for (let timeMs = 0; timeMs <= totalDurationMs; timeMs += stepMs) {
    const major = timeMs % (stepMs * 2) === 0;
    ticks.push({
      timeMs,
      major,
      label: major ? formatSecondsLabel(timeMs) : null,
    });
  }

  return ticks;
}

// The playhead moves every animation frame during playback. Only these small
// readouts subscribe to currentTime, so the 1800-line Timeline body does not
// re-render at 60fps; anything that needs the time in a handler reads it from
// the store at that moment.
const selectCurrentTime = (state: { currentTime: number }) => state.currentTime;

const PlayheadTimecode = memo(function PlayheadTimecode({ fps }: { fps: number }) {
  const currentTime = useAppStore(selectCurrentTime);
  return <span className="text-text-primary">{formatTimecode(currentTime, fps)}</span>;
});

const TrackPlayhead = memo(function TrackPlayhead({ totalDurationMs }: { totalDurationMs: number }) {
  const currentTime = useAppStore(selectCurrentTime);
  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-20 w-px bg-accent-primary"
      style={{ left: `${(currentTime / totalDurationMs) * 100}%` }}
    />
  );
});

const CollapsedProgress = memo(function CollapsedProgress({ totalDurationMs }: { totalDurationMs: number }) {
  const currentTime = useAppStore(selectCurrentTime);
  const progress = totalDurationMs > 0 ? (currentTime / totalDurationMs) * 100 : 0;
  return (
    <div
      className="mx-2 h-1.5 flex-1 overflow-hidden rounded-full bg-void"
      role="progressbar"
      aria-label="Timeline progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress)}
    >
      <div
        className="h-full rounded-full"
        style={{
          width: `${progress}%`,
          background:
            'linear-gradient(90deg, var(--color-gradient-progress-start), var(--color-gradient-progress-end))',
        }}
      />
    </div>
  );
});

/** The playhead and the sequence length, as one data readout. */
function TimecodeReadout({ fps, totalDurationMs }: { fps: number; totalDurationMs: number }) {
  return (
    <span className="data-mono flex-none whitespace-nowrap text-text-muted">
      <PlayheadTimecode fps={fps} /> / {formatTimecode(totalDurationMs, fps)}
    </span>
  );
}

/** Play is the one lit control: a cap at rest, a selected cap while playing. */
function playButtonClass(isPlaying: boolean) {
  return cn(
    TOOL_BUTTON_CLASS,
    'raised-control w-[3.25rem] text-accent-primary hover:bg-transparent hover:text-accent-primary-hover',
    isPlaying && 'selected-cap',
  );
}

const TransportControls = memo(function TransportControls({
  isPlaying,
  onTogglePlay,
  onStop,
  onStepBackward,
  onStepForward,
  onSkipToStart,
  onSkipToEnd,
}: {
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onStepBackward: () => void;
  onStepForward: () => void;
  onSkipToStart: () => void;
  onSkipToEnd: () => void;
}) {
  return (
    <div role="group" aria-label="Transport" className="flex flex-none items-center gap-0.5">
      <button
        type="button"
        onClick={onSkipToStart}
        className={TOOL_BUTTON_CLASS}
        aria-label="Skip to beginning"
        title="Skip to beginning"
      >
        Start
      </button>
      <button
        type="button"
        onClick={onStepBackward}
        className={TOOL_BUTTON_CLASS}
        aria-label="Step backward one frame"
        title="Step backward one frame"
      >
        Back
      </button>
      <button
        type="button"
        onClick={onTogglePlay}
        className={playButtonClass(isPlaying)}
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? 'Pause' : 'Play'}
      </button>
      <button
        type="button"
        onClick={onStop}
        className={TOOL_BUTTON_CLASS}
        aria-label="Stop playback"
        title="Stop playback"
      >
        Stop
      </button>
      <button
        type="button"
        onClick={onStepForward}
        className={TOOL_BUTTON_CLASS}
        aria-label="Step forward one frame"
        title="Step forward one frame"
      >
        Next
      </button>
      <button
        type="button"
        onClick={onSkipToEnd}
        className={TOOL_BUTTON_CLASS}
        aria-label="Skip to end"
        title="Skip to end"
      >
        End
      </button>
    </div>
  );
});

/**
 * Lane zoom, floated on the ruler it scales (the way Canvas floats its own
 * zoom over the artboard). In the tool row it pushed the clip tools onto a
 * second line at the 1200px window.
 */
const ZoomControls = memo(function ZoomControls({
  zoom,
  onZoomChange,
  className,
}: {
  zoom: number;
  onZoomChange: (zoom: number) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Timeline zoom"
      className={cn('raised-panel flex h-7 items-center gap-0.5 px-0.5', className)}
    >
      <button
        type="button"
        onClick={() => onZoomChange(Math.max(MIN_ZOOM, zoom - ZOOM_STEP))}
        disabled={zoom <= MIN_ZOOM}
        className={cn(TOOL_BUTTON_CLASS, 'h-6')}
        aria-label="Zoom out"
      >
        Out
      </button>
      <span className="data-mono w-10 text-center text-text-primary">{Math.round(zoom * 100)}%</span>
      <button
        type="button"
        onClick={() => onZoomChange(Math.min(MAX_ZOOM, zoom + ZOOM_STEP))}
        disabled={zoom >= MAX_ZOOM}
        className={cn(TOOL_BUTTON_CLASS, 'h-6')}
        aria-label="Zoom in"
      >
        In
      </button>
    </div>
  );
});

/** Time ruler keyboard steps (ms): arrow keys, and Shift+arrow. */
const RULER_KEY_STEP_MS = 1000;
const RULER_KEY_STEP_LARGE_MS = 10000;

const TimeRuler = memo(function TimeRuler({
  totalDurationMs,
  playRange,
  zoom,
  onSeek,
}: {
  totalDurationMs: number;
  playRange: TimelinePlayRange | null;
  zoom: number;
  onSeek: (timeMs: number) => void;
}) {
  const ticks = useMemo(() => buildTimelineTicks(totalDurationMs, zoom), [totalDurationMs, zoom]);
  const currentTime = useAppStore(selectCurrentTime);

  // Slider keyboard contract: arrows step one second (Shift: ten), Page
  // Up/Down a tenth of the sequence, Home/End jump to either end.
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? RULER_KEY_STEP_LARGE_MS : RULER_KEY_STEP_MS;
    const page = Math.max(RULER_KEY_STEP_MS, Math.round(totalDurationMs / 10));
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = currentTime + step;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        next = currentTime - step;
        break;
      case 'PageUp':
        next = currentTime + page;
        break;
      case 'PageDown':
        next = currentTime - page;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = totalDurationMs;
        break;
    }
    if (next === null) return;
    event.preventDefault();
    // The timeline's own shortcuts (S split, Delete) must not also see it.
    event.stopPropagation();
    onSeek(Math.max(0, Math.min(totalDurationMs, Math.round(next))));
  };

  return (
    <div
      // Sticky, so the scale (and the zoom floated on it) stays in view while
      // the lanes scroll under it.
      className="sticky top-0 z-30 border-b border-border bg-canvas"
      style={{ height: RULER_HEIGHT }}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        onSeek(Math.round(ratio * totalDurationMs));
      }}
      onKeyDown={handleKeyDown}
      role="slider"
      tabIndex={0}
      aria-label="Time ruler"
      aria-valuemin={0}
      aria-valuemax={totalDurationMs}
      aria-valuenow={currentTime}
      aria-valuetext={`${formatSecondsLabel(currentTime)} of ${formatSecondsLabel(totalDurationMs)}`}
    >
      {playRange ? (
        <div
          className="absolute inset-y-0 rounded-sm bg-accent-primary/10"
          style={{
            left: `${(playRange.startMs / totalDurationMs) * 100}%`,
            width: `${((playRange.endMs - playRange.startMs) / totalDurationMs) * 100}%`,
          }}
        />
      ) : null}

      {ticks.map((tick) => (
        <div
          key={tick.timeMs}
          className="absolute inset-y-0"
          style={{ left: `${(tick.timeMs / totalDurationMs) * 100}%` }}
        >
          <div
            className={cn(
              'absolute bottom-0 left-0 w-px',
              tick.major ? 'h-4 bg-text-muted/40' : 'h-2.5 bg-text-muted/20',
            )}
          />
          {tick.label ? (
            <span className="absolute left-1 top-1 whitespace-nowrap data-mono text-text-muted">
              {tick.label}
            </span>
          ) : null}
        </div>
      ))}

      <div
        className="absolute inset-y-0 z-20 w-px bg-accent-primary"
        style={{ left: `${(currentTime / totalDurationMs) * 100}%` }}
      >
        <div className="absolute -left-1 -top-0.5 h-2 w-2 rounded-full bg-accent-primary shadow-accent-subtle" />
      </div>
    </div>
  );
});

const TrackHeader = memo(function TrackHeader({
  track,
  clipCount,
  isSelected,
  onSelect,
  onToggleMute,
  onToggleSolo,
  onToggleHidden,
  onToggleLocked,
  onDelete,
}: {
  track: TimelineTrack;
  clipCount: number;
  isSelected: boolean;
  onSelect: () => void;
  onToggleMute: () => void;
  onToggleSolo: () => void;
  onToggleHidden: () => void;
  onToggleLocked: () => void;
  onDelete: () => void;
}) {
  const engagedClass = 'text-accent-primary';

  // The row is not itself a control: a full-row select button sits behind the
  // content and the track toggles are its siblings, so no interactive element
  // is nested in another (a role="button" row holding buttons was invalid
  // ARIA and made Enter on a toggle ambiguous). The content above it lets
  // pointer events through to that button; only the toggles take them back.
  return (
    <div
      className={cn(
        'relative flex h-[68px] w-full flex-col justify-center gap-1 border-b border-border px-3 text-left transition',
        isSelected ? 'bg-accent-primary-muted' : 'bg-surface hover:bg-elevated/70',
      )}
      data-testid={`timeline-track-row-${track.id}`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={isSelected}
        aria-label={`Select track ${track.name}`}
        className="absolute inset-0 h-full w-full cursor-pointer"
      />
      <div className="pointer-events-none relative flex min-w-0 items-baseline justify-between gap-2">
        <p className="min-w-0 truncate text-text-primary" title={track.name}>{track.name}</p>
        <p className="mono-label flex-none text-text-muted">
          {track.kind}, {clipCount} clip{clipCount === 1 ? '' : 's'}
        </p>
      </div>
      <div className="pointer-events-none relative flex items-center gap-1">
        {track.kind === 'video' || track.kind === 'audio' ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleMute();
            }}
            className={cn(TOOL_BUTTON_CLASS, 'pointer-events-auto', track.muted && engagedClass)}
            aria-label={track.muted ? 'Unmute track' : 'Mute track'}
          >
            {track.muted ? 'Unmute' : 'Mute'}
          </button>
        ) : null}
        {track.kind === 'audio' ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleSolo();
            }}
            className={segmentClass(track.solo, 'pointer-events-auto px-1.5')}
            aria-label={track.solo ? 'Disable solo track' : 'Solo track'}
          >
            Solo
          </button>
        ) : null}
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleHidden();
          }}
          className={cn(TOOL_BUTTON_CLASS, 'pointer-events-auto', track.hidden && engagedClass)}
          aria-label={track.hidden ? 'Show track' : 'Hide track'}
        >
          {track.hidden ? 'Show' : 'Hide'}
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleLocked();
          }}
          className={cn(TOOL_BUTTON_CLASS, 'pointer-events-auto', track.locked && engagedClass)}
          aria-label={track.locked ? 'Unlock track' : 'Lock track'}
        >
          {track.locked ? 'Unlock' : 'Lock'}
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
          disabled={track.locked}
          className={cn(TOOL_BUTTON_DANGER_CLASS, 'pointer-events-auto ml-auto')}
          aria-label={`Delete track ${track.name}`}
          title={track.locked ? 'Unlock the track to delete it' : `Delete track ${track.name}`}
        >
          Delete
        </button>
      </div>
    </div>
  );
});

const TimelineClipBlock = memo(function TimelineClipBlock({
  clip,
  mediaAsset,
  sceneName,
  isPlaceholder,
  totalDurationMs,
  selected,
  activeRetakeRangeId,
  draftRetakeRange,
  onSelect,
}: {
  clip: TimelineClip;
  mediaAsset: MediaAsset | null;
  sceneName?: string | null;
  isPlaceholder?: boolean;
  totalDurationMs: number;
  selected: boolean;
  activeRetakeRangeId?: string | null;
  draftRetakeRange?: Pick<TimelineRetakeDraftRange, 'startMs' | 'endMs'> | null;
  onSelect: () => void;
}) {
  const leftPct = (clip.startMs / totalDurationMs) * 100;
  const widthPct = Math.max(2, (clip.durationMs / totalDurationMs) * 100);
  // Clips are tinted by what they hold, which is what the capability palette names.
  const baseColor = mediaAsset?.type === 'video' ? 'var(--color-capability-video)' : 'var(--color-capability-image)';
  const backgroundImage =
    mediaAsset?.type === 'audio'
      ? null
      : mediaAsset?.posterUrl || mediaAsset?.thumbnailUrl || mediaAsset?.previewUrl || null;
  const beatMarkers = clip.storyboardBeatMarkers
    .filter((marker) => marker.relativeStartMs >= 0 && marker.relativeStartMs <= clip.durationMs)
    .sort((left, right) => left.relativeStartMs - right.relativeStartMs);
  const waveformBars = mediaAsset?.waveformSummary?.length
    ? mediaAsset.waveformSummary
    : [0.28, 0.52, 0.74, 0.43, 0.66, 0.34, 0.8, 0.58, 0.41, 0.7, 0.49, 0.61];
  const audioGainLabel = `${Math.round(clip.gain * 100)}%`;
  const retakeRanges = [...clip.retakeRanges].sort((left, right) => left.startMs - right.startMs);
  const hasDraftRetakeRange =
    draftRetakeRange?.startMs !== null &&
    draftRetakeRange?.startMs !== undefined &&
    draftRetakeRange?.endMs !== null &&
    draftRetakeRange?.endMs !== undefined &&
    draftRetakeRange.endMs > draftRetakeRange.startMs;

  return (
    <button
      type="button"
      className={cn(
        'absolute top-2 h-[52px] overflow-hidden rounded-sm border text-left transition',
        selected
          ? 'z-10 border-accent-primary shadow-accent-subtle'
          : 'border-border hover:border-accent-primary/40 hover:shadow-lg',
      )}
      style={{
        left: `${leftPct}%`,
        width: `${widthPct}%`,
        minWidth: '84px',
        background: selected
          ? `linear-gradient(135deg, color-mix(in srgb, ${baseColor} 24%, transparent), color-mix(in srgb, var(--color-elevated) 92%, transparent))`
          : `linear-gradient(135deg, color-mix(in srgb, ${baseColor} 12%, transparent), color-mix(in srgb, var(--color-elevated) 88%, transparent))`,
      }}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      aria-label={`Timeline clip ${clip.label}`}
      data-testid={`timeline-clip-${clip.id}`}
    >
      {backgroundImage ? (
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage: `url("${backgroundImage}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      ) : null}

      {clip.transitionIn ? (
        <div
          className="absolute inset-y-0 left-0 bg-linear-to-r from-sheen-edge to-transparent"
          style={{
            width: `${Math.min(24, (clip.transitionIn.durationMs / Math.max(clip.durationMs, 1)) * 100)}%`,
          }}
        />
      ) : null}
      {clip.transitionOut ? (
        <div
          className="absolute inset-y-0 right-0 bg-linear-to-l from-sheen-edge to-transparent"
          style={{
            width: `${Math.min(24, (clip.transitionOut.durationMs / Math.max(clip.durationMs, 1)) * 100)}%`,
          }}
        />
      ) : null}

      {clip.storyboardDerived && beatMarkers.length > 0 ? (
        <div className="pointer-events-none absolute inset-x-2 bottom-1 h-2">
          {beatMarkers.map((marker) => {
            const left = Math.max(
              0,
              Math.min(98, (marker.relativeStartMs / Math.max(clip.durationMs, 1)) * 100),
            );

            return (
              <span
                key={marker.id}
                className="absolute bottom-0 h-2 w-px rounded-full bg-accent-primary/90 shadow-[0_0_0_1px_rgba(0,0,0,0.2)]"
                style={{ left: `${left}%` }}
                title={marker.label}
                data-testid={`timeline-clip-beat-marker-${clip.id}-${marker.id}`}
              />
            );
          })}
        </div>
      ) : null}
      {mediaAsset?.type === 'audio' ? (
        <div className="pointer-events-none absolute inset-x-3 top-3 bottom-5 flex items-end gap-1 opacity-80">
          {waveformBars.map((value, index) => (
            <span
              key={`${clip.id}-wave-${index}`}
              className="flex-1 rounded-full bg-text-primary/70"
              style={{ height: `${Math.max(18, Math.min(100, value * 100))}%` }}
            />
          ))}
        </div>
      ) : null}
      {retakeRanges.length > 0 ? (
        <div className="pointer-events-none absolute inset-x-2 top-8 h-3">
          {retakeRanges.map((range) => {
            const left = Math.max(0, Math.min(100, (range.startMs / Math.max(clip.durationMs, 1)) * 100));
            const width = Math.max(
              4,
              Math.min(
                100 - left,
                ((range.endMs - range.startMs) / Math.max(clip.durationMs, 1)) * 100,
              ),
            );
            const tone = getRetakeRangeTone(range.status);

            return (
              <span
                key={range.id}
                className={cn(
                  'absolute inset-y-0 rounded-full border',
                  tone.overlay,
                  activeRetakeRangeId === range.id ? 'shadow-[0_0_0_1px_var(--color-sheen-edge)]' : '',
                )}
                style={{ left: `${left}%`, width: `${width}%` }}
                title={`Retake ${formatRetakeRangeLabel(range.startMs, range.endMs)}`}
                data-testid={`timeline-clip-retake-range-${clip.id}-${range.id}`}
              />
            );
          })}
        </div>
      ) : null}
      {hasDraftRetakeRange ? (
        <span
          className="pointer-events-none absolute top-8 h-3 rounded-full border border-dashed border-status-warning/80 bg-status-warning/20"
          style={{
            left: `${((draftRetakeRange!.startMs ?? 0) / Math.max(clip.durationMs, 1)) * 100}%`,
            width: `${Math.max(
              4,
              (((draftRetakeRange!.endMs ?? 0) - (draftRetakeRange!.startMs ?? 0)) /
                Math.max(clip.durationMs, 1)) *
                100,
            )}%`,
          }}
          data-testid={`timeline-clip-retake-draft-${clip.id}`}
        />
      ) : null}

      <div className="relative flex h-full flex-col justify-between p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-text-primary">{clip.label}</span>
          <span className="rounded-full bg-canvas/80 px-2 py-0.5 mono-label text-text-muted">
            {mediaAsset?.type ?? 'clip'}
          </span>
        </div>
        {clip.storyboardDerived ? (
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="rounded-full border border-border bg-canvas/80 px-1.5 py-0.5 mono-label text-text-muted">
              Derived
            </span>
            {isPlaceholder ? (
              <span className="rounded-full border border-status-warning-border bg-status-warning-muted px-1.5 py-0.5 mono-label text-status-warning">
                Placeholder
              </span>
            ) : null}
            {clip.transitionOut ? (
              // Carried from the storyboard's transition into the next scene.
              <span
                className="truncate rounded-full border border-border bg-canvas/80 px-1.5 py-0.5 mono-label text-text-muted"
                data-testid={`timeline-clip-transition-out-${clip.id}`}
              >
                {`${clip.transitionOut.type} ${formatSecondsLabel(clip.transitionOut.durationMs)}`}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <span className="type-caption truncate">
            {clip.storyboardDerived
              ? (sceneName ?? 'Storyboard scene')
              : mediaAsset?.type === 'audio'
                ? `Gain ${audioGainLabel} / Fade ${formatSecondsLabel(clip.fadeInMs)}`
                : `${clip.transitionIn ? clip.transitionIn.type : 'cut'} / ${clip.transitionOut ? clip.transitionOut.type : 'cut'}`}
          </span>
          <span className="data-mono flex-none text-text-muted">{formatSecondsLabel(clip.durationMs)}</span>
        </div>
        {retakeRanges.length > 0 || hasDraftRetakeRange ? (
          <div className="mt-1 flex items-center gap-1.5">
            {retakeRanges.length > 0 ? (
              <span
                className="rounded-full border border-accent-primary/30 bg-accent-primary-muted px-1.5 py-0.5 mono-label text-accent-primary"
                data-testid={`timeline-clip-retake-badge-${clip.id}`}
              >
                {retakeRanges.length} retake{retakeRanges.length === 1 ? '' : 's'}
              </span>
            ) : null}
            {hasDraftRetakeRange ? (
              <span className="rounded-full border border-status-warning-border bg-status-warning-muted px-1.5 py-0.5 mono-label text-status-warning">
                Draft
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </button>
  );
});

export const Timeline = memo(function Timeline() {
  const timelineRootRef = useRef<HTMLDivElement>(null);
  const {
    projects,
    activeProjectId,
    activeSceneId,
    setActiveScene,
    mediaAssets,
    timelineSequences,
    timelineTracks,
    timelineClips,
    activeTimelineSequenceId,
    activeTimelineClipId,
    activeTimelineRetakeRangeId,
    setActiveTimelineSequence,
    setActiveTimelineClip,
    setActiveTimelineRetakeRange,
    ensureTimelineSequenceForProject,
    createTimelineTrack,
    createTimelineClip,
    createTimelineClipRetakeRange,
    updateTimelineTrack,
    deleteTimelineTrack,
    setTimelineFps,
    moveTimelineClip,
    splitTimelineClip,
    duplicateTimelineClip,
    deleteTimelineClip,
    setTimelineSequencePlayRange,
    timelineMode,
    setTimelineMode,
    playState,
    onionSkinEnabled,
    setOnionSkinEnabled,
    timelineStop,
    timelinePause,
    toggleTimelinePlayback,
    seekTo,
    seekBy,
  } = useAppStore(
    useShallow((state) => ({
      projects: state.projects,
      activeProjectId: state.activeProjectId,
      activeSceneId: state.activeSceneId,
      setActiveScene: state.setActiveScene,
      mediaAssets: state.mediaAssets,
      timelineSequences: state.timelineSequences,
      timelineTracks: state.timelineTracks,
      timelineClips: state.timelineClips,
      activeTimelineSequenceId: state.activeTimelineSequenceId,
      activeTimelineClipId: state.activeTimelineClipId,
      activeTimelineRetakeRangeId: state.activeTimelineRetakeRangeId,
      setActiveTimelineSequence: state.setActiveTimelineSequence,
      setActiveTimelineClip: state.setActiveTimelineClip,
      setActiveTimelineRetakeRange: state.setActiveTimelineRetakeRange,
      ensureTimelineSequenceForProject: state.ensureTimelineSequenceForProject,
      createTimelineTrack: state.createTimelineTrack,
      createTimelineClip: state.createTimelineClip,
      createTimelineClipRetakeRange: state.createTimelineClipRetakeRange,
      updateTimelineTrack: state.updateTimelineTrack,
      deleteTimelineTrack: state.deleteTimelineTrack,
      setTimelineFps: state.setTimelineFps,
      moveTimelineClip: state.moveTimelineClip,
      splitTimelineClip: state.splitTimelineClip,
      duplicateTimelineClip: state.duplicateTimelineClip,
      deleteTimelineClip: state.deleteTimelineClip,
      setTimelineSequencePlayRange: state.setTimelineSequencePlayRange,
      timelineMode: state.timelineMode,
      setTimelineMode: state.setTimelineMode,
      playState: state.playState,
      onionSkinEnabled: state.onionSkinEnabled,
      setOnionSkinEnabled: state.setOnionSkinEnabled,
      timelineStop: state.timelineStop,
      timelinePause: state.timelinePause,
      toggleTimelinePlayback: state.toggleTimelinePlayback,
      seekTo: state.seekTo,
      seekBy: state.seekBy,
    })),
  );

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [zoom, setZoom] = useState(1.5);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [trackDeleteTargetId, setTrackDeleteTargetId] = useState<string | null>(null);
  const [insertMediaId, setInsertMediaId] = useState('');
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [retakeDraftRange, setRetakeDraftRange] = useState<TimelineRetakeDraftRange | null>(null);
  const [isTrackSidebarCollapsed, setIsTrackSidebarCollapsed] = useState(false);
  const [isInspectorCollapsed, setIsInspectorCollapsed] = useState(false);
  // Retake marking is a short focused task on one video clip: while it runs,
  // the tool row holds only the retake controls, so they fit on one line.
  const [retakeClipId, setRetakeClipId] = useState<string | null>(null);

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? null;
  const storyboardScenes = activeProject?.scenes ?? EMPTY_SCENES;

  useEffect(() => {
    if (!activeProjectId) {
      return;
    }

    const project = projects.find((item) => item.id === activeProjectId) ?? null;
    // A stored selection only counts when it belongs to this project; one
    // saved by an older build can still point at another project's sequence.
    const selectedSequence = activeTimelineSequenceId
      ? timelineSequences.find((sequence) => sequence.id === activeTimelineSequenceId)
      : undefined;
    const ownSelection = selectedSequence?.projectId === activeProjectId ? selectedSequence.id : null;
    const preferredSequenceId = ownSelection ?? project?.timelineSequenceId ?? null;
    if (preferredSequenceId) {
      setActiveTimelineSequence(preferredSequenceId);
      return;
    }

    const sequence = ensureTimelineSequenceForProject(activeProjectId);
    if (sequence) {
      setActiveTimelineSequence(sequence.id);
    }
  }, [
    activeProjectId,
    activeTimelineSequenceId,
    ensureTimelineSequenceForProject,
    projects,
    setActiveTimelineSequence,
    timelineSequences,
  ]);

  const activeSequence =
    (activeTimelineSequenceId
      ? timelineSequences.find((sequence) => sequence.id === activeTimelineSequenceId)
      : null) ??
    (activeProject?.timelineSequenceId
      ? timelineSequences.find((sequence) => sequence.id === activeProject.timelineSequenceId)
      : null) ??
    null;

  const sequenceTracks = useMemo(
    () =>
      activeSequence
        ? timelineTracks
            .filter((track) => track.sequenceId === activeSequence.id)
            .sort((left, right) => left.orderIndex - right.orderIndex)
        : [],
    [activeSequence, timelineTracks],
  );
  const clipsByTrackId = useMemo(() => {
    const map = new Map<string, TimelineClip[]>();

    for (const clip of timelineClips) {
      if (!sequenceTracks.some((track) => track.id === clip.trackId)) {
        continue;
      }

      const current = map.get(clip.trackId) ?? [];
      current.push(clip);
      map.set(clip.trackId, current);
    }

    for (const [trackId, clips] of map.entries()) {
      map.set(
        trackId,
        [...clips].sort((left, right) => left.startMs - right.startMs),
      );
    }

    return map;
  }, [sequenceTracks, timelineClips]);
  const clipLookup = useMemo(() => new Map(timelineClips.map((clip) => [clip.id, clip])), [timelineClips]);
  const mediaLookup = useMemo(() => new Map(mediaAssets.map((asset) => [asset.id, asset])), [mediaAssets]);
  const sceneLookup = useMemo(
    () => new Map(storyboardScenes.map((scene) => [scene.id, scene])),
    [storyboardScenes],
  );
  const activeClip = activeTimelineClipId ? clipLookup.get(activeTimelineClipId) ?? null : null;
  const activeClipMediaAsset = activeClip ? mediaLookup.get(activeClip.mediaAssetId) ?? null : null;
  // A clip on a locked track cannot be split, duplicated or deleted; the
  // store refuses those edits, so the controls say so instead of doing nothing.
  const activeClipLocked = activeClip
    ? Boolean(timelineTracks.find((track) => track.id === activeClip.trackId)?.locked)
    : false;
  const activeClipDraftRange =
    activeClip && retakeDraftRange?.clipId === activeClip.id ? retakeDraftRange : null;
  const canAuthorRetake = activeClipMediaAsset?.type === 'video';
  const canCreateRetake =
    canAuthorRetake &&
    activeClipDraftRange?.startMs !== null &&
    activeClipDraftRange?.startMs !== undefined &&
    activeClipDraftRange?.endMs !== null &&
    activeClipDraftRange?.endMs !== undefined &&
    activeClipDraftRange.endMs > activeClipDraftRange.startMs;
  const isRetakeMode = Boolean(activeClip && canAuthorRetake && retakeClipId === activeClip.id);
  const hasRetakeDraftEdge =
    activeClipDraftRange !== null &&
    (activeClipDraftRange.startMs !== null || activeClipDraftRange.endMs !== null);
  const retakeStatusMessage = canCreateRetake
    ? formatRetakeRangeLabel(activeClipDraftRange!.startMs!, activeClipDraftRange!.endMs!)
    : hasRetakeDraftEdge
      ? 'Mark the other end.'
      : 'Mark in and out.';

  useEffect(() => {
    if (!mediaAssets.length) {
      setInsertMediaId('');
      return;
    }

    if (!insertMediaId || !mediaAssets.some((asset) => asset.id === insertMediaId)) {
      setInsertMediaId(mediaAssets[0].id);
    }
  }, [insertMediaId, mediaAssets]);

  useEffect(() => {
    if (activeClip?.trackId) {
      setSelectedTrackId(activeClip.trackId);
    }
  }, [activeClip?.trackId]);

  useEffect(() => {
    if (!retakeDraftRange) {
      return;
    }

    if (!activeClip || retakeDraftRange.clipId !== activeClip.id || activeClipMediaAsset?.type !== 'video') {
      setRetakeDraftRange((current) => {
        if (!current) {
          return current;
        }

        if (
          !activeClip ||
          current.clipId !== activeClip.id ||
          activeClipMediaAsset?.type !== 'video'
        ) {
          return null;
        }

        return current;
      });
    }
  }, [activeClip, activeClipMediaAsset?.type, retakeDraftRange]);

  const selectedMediaAsset = mediaAssets.find((asset) => asset.id === insertMediaId) ?? mediaAssets[0] ?? null;
  const totalDurationMs = Math.max(activeSequence?.durationMs ?? 0, activeSequence?.playRange?.endMs ?? 0, 10000);
  const frameStepMs = Math.max(1, Math.round(1000 / Math.max(activeSequence?.fps ?? 24, 1)));
  const selectedTrack = sequenceTracks.find((track) => track.id === (activeClip?.trackId ?? selectedTrackId)) ?? null;

  const ensureCompatibleTrack = useCallback(
    (asset: MediaAsset) => {
      if (!activeSequence) {
        return null;
      }

      const targetKind = getTrackKindForMediaAsset(asset);
      const existing =
        sequenceTracks.find((track) => !track.locked && track.kind === targetKind) ??
        (targetKind === 'image'
          ? sequenceTracks.find((track) => !track.locked && track.kind === 'overlay')
          : null);

      if (existing) {
        return existing;
      }

      return createTimelineTrack(activeSequence.id, {
        kind: targetKind,
        name:
          targetKind === 'video'
            ? `Video ${sequenceTracks.length + 1}`
            : targetKind === 'audio'
              ? `Audio ${sequenceTracks.length + 1}`
              : `Image ${sequenceTracks.length + 1}`,
      });
    },
    [activeSequence, createTimelineTrack, sequenceTracks],
  );

  const placeClip = useCallback(
    (asset: MediaAsset, startMs: number, trackId?: string) => {
      if (!activeSequence) {
        return;
      }

      // The requested track wins when it is unlocked and fits the asset;
      // otherwise find (or create) a compatible one.
      const requestedTrack = trackId
        ? sequenceTracks.find(
            (track) =>
              track.id === trackId &&
              !track.locked &&
              (track.kind === getTrackKindForMediaAsset(asset) ||
                (asset.type === 'image' && track.kind === 'overlay')),
          )
        : undefined;
      const compatibleTrack = requestedTrack ?? ensureCompatibleTrack(asset);

      if (!compatibleTrack) {
        return;
      }

      const clip = createTimelineClip({
        trackId: compatibleTrack.id,
        mediaAssetId: asset.id,
        sceneId: activeSceneId ?? null,
        startMs,
        durationMs: getClipDurationForAsset(asset),
        label: asset.name,
        posterUrl: asset.posterUrl ?? asset.thumbnailUrl ?? asset.previewUrl,
      });

      if (clip) {
        setActiveTimelineClip(clip.id);
      }
    },
    [activeSceneId, activeSequence, createTimelineClip, ensureCompatibleTrack, sequenceTracks, setActiveTimelineClip],
  );
  // An import made before its length was read gets it read here, so the clip
  // is as long as the file.
  const placeClipRef = useRef(placeClip);
  useEffect(() => {
    placeClipRef.current = placeClip;
  }, [placeClip]);
  const insertClip = useCallback(
    (asset: MediaAsset, startMs: number, trackId?: string) => {
      if (needsMediaDuration(asset)) {
        void withMediaDuration(asset).then((measured) => placeClipRef.current(measured, startMs, trackId));
      } else {
        placeClip(asset, startMs, trackId);
      }
    },
    [placeClip],
  );

  const handleAddTrack = useCallback(() => {
    if (!activeSequence) {
      return;
    }

    const targetKind = selectedMediaAsset ? getTrackKindForMediaAsset(selectedMediaAsset) : 'video';
    createTimelineTrack(activeSequence.id, {
      kind: targetKind,
      name:
        targetKind === 'video'
          ? `Video ${sequenceTracks.length + 1}`
          : targetKind === 'audio'
            ? `Audio ${sequenceTracks.length + 1}`
            : `Image ${sequenceTracks.length + 1}`,
    });
  }, [activeSequence, createTimelineTrack, selectedMediaAsset, sequenceTracks.length]);

  const trackDeleteTarget = trackDeleteTargetId
    ? sequenceTracks.find((track) => track.id === trackDeleteTargetId) ?? null
    : null;
  const trackDeleteClipCount = trackDeleteTarget ? clipsByTrackId.get(trackDeleteTarget.id)?.length ?? 0 : 0;

  const handleConfirmDeleteTrack = useCallback(() => {
    if (trackDeleteTargetId) {
      // The slice removes the track's clips, their retake takes and bindings,
      // and clears the active clip/range/take when they lived on this track.
      deleteTimelineTrack(trackDeleteTargetId);
      setSelectedTrackId((current) => (current === trackDeleteTargetId ? null : current));
    }
    setTrackDeleteTargetId(null);
  }, [deleteTimelineTrack, trackDeleteTargetId]);

  const handleFpsChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const fps = Number(event.target.value);
      if (Number.isFinite(fps) && fps > 0) {
        setTimelineFps(fps);
      }
    },
    [setTimelineFps],
  );
  const sequenceFps = activeSequence?.fps ?? 24;
  const fpsOptions = SEQUENCE_FPS_OPTIONS.includes(sequenceFps)
    ? SEQUENCE_FPS_OPTIONS
    : [...SEQUENCE_FPS_OPTIONS, sequenceFps].sort((left, right) => left - right);

  const handleAddClip = useCallback(() => {
    if (!selectedMediaAsset) {
      return;
    }

    insertClip(selectedMediaAsset, activeSequence?.durationMs ?? 0, selectedTrack?.id);
  }, [activeSequence?.durationMs, insertClip, selectedMediaAsset, selectedTrack?.id]);

  const handleMarkRetakeBoundary = useCallback(
    (edge: 'startMs' | 'endMs') => {
      if (!activeClip || !canAuthorRetake) {
        return;
      }
      const clipLocalPlayheadMs = clampClipRelativeTime(useAppStore.getState().currentTime, activeClip);

      setRetakeDraftRange((current) => {
        const next =
          current?.clipId === activeClip.id
            ? { ...current }
            : {
                clipId: activeClip.id,
                startMs: null,
                endMs: null,
              };

        next[edge] = clipLocalPlayheadMs;
        return next;
      });
    },
    [activeClip, canAuthorRetake],
  );

  const handleCreateRetake = useCallback(() => {
    if (!activeClip || !canCreateRetake || !activeClipDraftRange) {
      return;
    }

    const nextRange = createTimelineClipRetakeRange(activeClip.id, {
      startMs: activeClipDraftRange.startMs!,
      endMs: activeClipDraftRange.endMs!,
    });

    if (nextRange) {
      setRetakeDraftRange(null);
      setRetakeClipId(null);
      setActiveTimelineRetakeRange(nextRange.id);
    }
  }, [
    activeClip,
    activeClipDraftRange,
    canCreateRetake,
    createTimelineClipRetakeRange,
    setActiveTimelineRetakeRange,
  ]);

  const handleClearRetakeDraft = useCallback(() => {
    setRetakeDraftRange((current) => {
      if (!activeClip || !current || current.clipId !== activeClip.id) {
        return null;
      }

      return null;
    });
  }, [activeClip]);

  const handleTrackInsert = useCallback(
    (event: React.MouseEvent<HTMLDivElement>, track: TimelineTrack) => {
      if (!selectedMediaAsset || track.locked) {
        return;
      }

      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      insertClip(selectedMediaAsset, Math.round(ratio * totalDurationMs), track.id);
    },
    [insertClip, selectedMediaAsset, totalDurationMs],
  );

  const handleSkipToStart = useCallback(() => {
    seekTo(activeSequence?.playRange?.startMs ?? 0);
    timelinePause();
  }, [activeSequence?.playRange?.startMs, seekTo, timelinePause]);

  const handleSkipToEnd = useCallback(() => {
    seekTo(activeSequence?.playRange?.endMs ?? totalDurationMs);
    timelinePause();
  }, [activeSequence?.playRange?.endMs, seekTo, timelinePause, totalDurationMs]);
  const handleStepBackward = useCallback(() => {
    seekBy(-frameStepMs);
    timelinePause();
  }, [frameStepMs, seekBy, timelinePause]);
  const handleStepForward = useCallback(() => {
    seekBy(frameStepMs);
    timelinePause();
  }, [frameStepMs, seekBy, timelinePause]);

  // How the focused timeline control got its focus: a clip, header or the
  // ruler someone clicked hands Space back to the transport (below).
  const focusModalityRef = useRef<FocusModalityTracker | null>(null);
  useEffect(() => {
    const root = timelineRootRef.current;
    if (!root) return;
    const tracker = trackFocusModality(root);
    focusModalityRef.current = tracker;
    return () => {
      tracker.dispose();
      focusModalityRef.current = null;
    };
  }, [isCollapsed]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableTarget(event.target)) {
        return;
      }
      // A modal dialog (image preview, export, a confirm) owns the keyboard:
      // S / Delete / Space must not edit the timeline hidden behind it.
      if (isWorkspaceShortcutBlocked(event)) {
        return;
      }

      // The handler listens on the whole window. A focused control elsewhere
      // that gives Space, Home/End or the arrows a meaning of its own (a
      // button Space presses, a slider, a tab list, the nav rail) keeps them;
      // inside the timeline itself Home/End and the arrows still seek. Space
      // is the exception: a focused control anywhere, the timeline's own
      // buttons and switches included, keeps it so Space can press it, and
      // it plays or pauses from the timeline itself. A timeline control that
      // took focus from a mouse click (a clip, a track header, the ruler) did
      // not ask for Space, so Space plays there too; one reached with Tab
      // keeps it.
      const insideTimeline =
        event.target instanceof Node && Boolean(timelineRootRef.current?.contains(event.target));
      const isNavigationKey = [' ', 'Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key);
      const spaceForTransport =
        event.key === ' ' && insideTimeline && Boolean(focusModalityRef.current?.focusedByPointer(event.target));
      if (
        isNavigationKey &&
        !spaceForTransport &&
        (!insideTimeline || event.key === ' ') &&
        ownsNavigationKeys(event.target)
      ) {
        return;
      }
      const hasCommandModifier = event.ctrlKey || event.metaKey;

      if (event.key === ' ' && !hasCommandModifier && !event.altKey) {
        event.preventDefault();
        toggleTimelinePlayback();
        return;
      }

      if (hasCommandModifier) {
        // Ctrl/Cmd chords belong to the app or the OS; only Ctrl/Cmd+D is ours.
        if (event.key.toLowerCase() === 'd' && activeClip) {
          event.preventDefault();
          duplicateTimelineClip(activeClip.id);
        }
        return;
      }

      if (event.key === 'Home') {
        event.preventDefault();
        seekTo(activeSequence?.playRange?.startMs ?? 0);
        return;
      }

      if (event.key === 'End') {
        event.preventDefault();
        seekTo(activeSequence?.playRange?.endMs ?? totalDurationMs);
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (event.altKey && activeClip && activeSequence) {
          moveTimelineClip(activeClip.id, {
            startMs: activeClip.startMs - Math.round(1000 / Math.max(activeSequence.fps, 1)),
          });
          return;
        }

        seekBy(event.shiftKey ? -1000 : -250);
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (event.altKey && activeClip && activeSequence) {
          moveTimelineClip(activeClip.id, {
            startMs: activeClip.startMs + Math.round(1000 / Math.max(activeSequence.fps, 1)),
          });
          return;
        }

        seekBy(event.shiftKey ? 1000 : 250);
        return;
      }

      if (event.key.toLowerCase() === 's' && !event.altKey && activeClip) {
        event.preventDefault();
        splitTimelineClip(activeClip.id, useAppStore.getState().currentTime);
        return;
      }

      if ((event.key === 'Delete' || event.key === 'Backspace') && activeClip && !activeClipLocked) {
        event.preventDefault();
        setDeleteTargetId(activeClip.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeClip,
    activeClipLocked,
    activeSequence,
    duplicateTimelineClip,
    moveTimelineClip,
    seekBy,
    seekTo,
    splitTimelineClip,
    toggleTimelinePlayback,
    totalDurationMs,
  ]);

  const showDeckPanes = !isTrackSidebarCollapsed || !isInspectorCollapsed;
  const sequenceClipCount = useMemo(
    () => Array.from(clipsByTrackId.values()).reduce((count, clips) => count + clips.length, 0),
    [clipsByTrackId],
  );
  const canExport = Boolean(activeSequence) && sequenceClipCount > 0;
  const exportTitle = !activeSequence
    ? 'Open a project to export its sequence.'
    : sequenceClipCount === 0
      ? 'Add a clip to the sequence to export it.'
      : activeSequence.playRange
        ? 'Export the play range as MP4'
        : 'Export the sequence as MP4';

  const hideTimelineButton = (
    <button
      type="button"
      onClick={() => setIsCollapsed(true)}
      className={TOOL_BUTTON_CLASS}
      aria-label="Collapse timeline"
      aria-expanded
      title="Collapse timeline"
    >
      <DisclosureState open className="text-inherit" />
    </button>
  );

  if (isCollapsed) {
    return (
      <motion.div
        initial={{ height: EXPANDED_HEIGHT }}
        animate={{ height: COLLAPSED_HEIGHT }}
        transition={{ duration: 0.2 }}
        className="flex items-center gap-3 overflow-hidden border-t border-border bg-elevated px-3"
      >
        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          className={TOOL_BUTTON_CLASS}
          aria-label="Expand timeline"
          aria-expanded={false}
          title="Expand timeline"
        >
          <DisclosureState open={false} className="text-inherit" />
        </button>
        <button
          type="button"
          onClick={toggleTimelinePlayback}
          className={playButtonClass(playState === 'playing')}
          aria-label={playState === 'playing' ? 'Pause' : 'Play'}
        >
          {playState === 'playing' ? 'Pause' : 'Play'}
        </button>
        <TimecodeReadout fps={sequenceFps} totalDurationMs={totalDurationMs} />
        <CollapsedProgress totalDurationMs={totalDurationMs} />
        <span className="data-mono flex-none text-text-muted">
          {sequenceTracks.length} {sequenceTracks.length === 1 ? 'track' : 'tracks'}
        </span>
      </motion.div>
    );
  }

  // The play range marks the sequence, so it stays in the tool row whatever is
  // selected; only retake marking (a task on one clip) takes the row over.
  const playRangeGroup = activeSequence ? (
    <div role="group" aria-label="Play range" className="flex flex-none items-center gap-0.5">
      <span className="mono-label mr-1.5 text-text-muted">Range</span>
      <button
        type="button"
        onClick={() =>
          setTimelineSequencePlayRange(activeSequence.id, {
            startMs: useAppStore.getState().currentTime,
            endMs: activeSequence.playRange?.endMs ?? totalDurationMs,
          })
        }
        className={TOOL_BUTTON_CLASS}
        aria-label="Mark range in"
        title="Start the play range at the playhead"
      >
        In
      </button>
      <button
        type="button"
        onClick={() =>
          setTimelineSequencePlayRange(activeSequence.id, {
            startMs: activeSequence.playRange?.startMs ?? 0,
            endMs: useAppStore.getState().currentTime,
          })
        }
        className={TOOL_BUTTON_CLASS}
        aria-label="Mark range out"
        title="End the play range at the playhead"
      >
        Out
      </button>
      <button
        type="button"
        onClick={() => setTimelineSequencePlayRange(activeSequence.id, null)}
        disabled={!activeSequence.playRange}
        className={TOOL_BUTTON_CLASS}
        aria-label="Clear play range"
        title={activeSequence.playRange ? 'Clear the play range' : 'No play range is set'}
      >
        Clear
      </button>
    </div>
  ) : null;

  const renderToolRowContext = () => {
    // No project: the lanes say so, once.
    if (!activeSequence) {
      return null;
    }

    if (isRetakeMode && activeClip) {
      return (
        <>
          <div role="group" aria-label="Retake range" className="flex flex-none items-center gap-0.5">
            <span className="mono-label mr-1.5 text-text-muted">Retake</span>
            <button
              type="button"
              onClick={() => handleMarkRetakeBoundary('startMs')}
              className={TOOL_BUTTON_CLASS}
              aria-label="Mark Retake In"
              title="Start the retake range at the playhead"
            >
              In
            </button>
            <button
              type="button"
              onClick={() => handleMarkRetakeBoundary('endMs')}
              className={TOOL_BUTTON_CLASS}
              aria-label="Mark Retake Out"
              title="End the retake range at the playhead"
            >
              Out
            </button>
          </div>
          <span
            className={cn(
              'min-w-0 truncate',
              canCreateRetake ? 'data-mono text-accent-primary' : 'type-caption',
            )}
            data-testid="timeline-retake-toolbar-status"
          >
            {retakeStatusMessage}
          </span>
          <div className="flex flex-none items-center gap-0.5">
            <button
              type="button"
              onClick={handleCreateRetake}
              disabled={!canCreateRetake}
              className={TOOL_BUTTON_CLASS}
              aria-label="Create Retake"
            >
              Create
            </button>
            <button
              type="button"
              onClick={handleClearRetakeDraft}
              disabled={!activeClipDraftRange}
              className={TOOL_BUTTON_CLASS}
              aria-label="Clear Retake Range"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setRetakeClipId(null)}
              className={TOOL_BUTTON_CLASS}
              aria-label="Finish retake"
              title="Leave retake marking"
            >
              Done
            </button>
          </div>
        </>
      );
    }

    if (activeClip) {
      return (
        <>
          <div role="group" aria-label="Clip" className="flex flex-none items-center gap-0.5">
            <button
              type="button"
              onClick={() => splitTimelineClip(activeClip.id, useAppStore.getState().currentTime)}
              disabled={activeClipLocked}
              className={TOOL_BUTTON_CLASS}
              aria-label="Split clip"
              title={activeClipLocked ? 'Unlock the track to split the clip' : 'Split clip at the playhead (S)'}
            >
              Split
            </button>
            <button
              type="button"
              onClick={() => duplicateTimelineClip(activeClip.id)}
              disabled={activeClipLocked}
              className={TOOL_BUTTON_CLASS}
              aria-label="Duplicate clip"
              title={activeClipLocked ? 'Unlock the track to duplicate the clip' : 'Duplicate clip (Ctrl+D)'}
            >
              Duplicate
            </button>
            <button
              type="button"
              onClick={() => setDeleteTargetId(activeClip.id)}
              disabled={activeClipLocked}
              className={TOOL_BUTTON_DANGER_CLASS}
              aria-label="Delete clip"
              title={activeClipLocked ? 'Unlock the track to delete the clip' : 'Delete clip (Delete)'}
            >
              Delete
            </button>
          </div>
          <button
            type="button"
            onClick={() => setRetakeClipId(activeClip.id)}
            disabled={!canAuthorRetake}
            className={TOOL_BUTTON_CLASS}
            aria-label="Mark retake range"
            title={canAuthorRetake ? 'Mark a retake range on this clip' : 'Retakes need a video clip.'}
          >
            Retake
          </button>
          {playRangeGroup}
        </>
      );
    }

    return (
      <>
        {playRangeGroup}
        {/* The inspector says this when it is open; one line, not two. */}
        {isInspectorCollapsed ? (
          <p className="type-caption min-w-0 truncate" title="Select a clip to split, duplicate, delete or retake it.">
            Select a clip to edit it.
          </p>
        ) : null}
      </>
    );
  };

  return (
    <motion.div
      ref={timelineRootRef}
      initial={{ height: COLLAPSED_HEIGHT }}
      animate={{ height: EXPANDED_HEIGHT }}
      transition={{ duration: 0.2 }}
      className="flex flex-col overflow-hidden border-t border-border bg-surface shadow-overlay"
    >
      {/* One row at the 1200px window: the mode, the transport and its
          readout, and the collapse control. Everything that edits the
          sequence lives in the canvas-mode tool row below the lanes, and the
          lane zoom floats on the ruler. */}
      <div className="flex h-11 flex-none flex-nowrap items-center gap-2 border-b border-border bg-elevated/90 px-3">
        <div
          role="group"
          aria-label="Timeline mode"
          className={cn(SEGMENT_GROUP_CLASS, 'flex-none flex-nowrap')}
        >
          {TIMELINE_MODES.map((mode) => {
            const active = timelineMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setTimelineMode(mode.id)}
                className={segmentClass(active, 'px-2')}
                aria-label={`${mode.id} mode`}
                aria-pressed={active}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        <div className="ml-2 flex flex-none items-center gap-2">
          <TransportControls
            isPlaying={playState === 'playing'}
            onTogglePlay={toggleTimelinePlayback}
            onStop={timelineStop}
            onStepBackward={handleStepBackward}
            onStepForward={handleStepForward}
            onSkipToStart={handleSkipToStart}
            onSkipToEnd={handleSkipToEnd}
          />
          <TimecodeReadout fps={sequenceFps} totalDurationMs={totalDurationMs} />
        </div>

        <div className="ml-auto flex flex-none items-center gap-2">
          {/* Onion skin draws over the storyboard frames, so it is offered
              where it has an effect. */}
          {timelineMode === 'storyboard' ? (
            <button
              type="button"
              onClick={() => setOnionSkinEnabled(!onionSkinEnabled)}
              className={segmentClass(onionSkinEnabled, 'px-2')}
              aria-label="Toggle onion skin"
              aria-pressed={onionSkinEnabled}
              title="Show neighbouring frames over the current one"
            >
              Onion
            </button>
          ) : null}
          {hideTimelineButton}
        </div>
      </div>

      {timelineMode === 'storyboard' ? (
        <StoryboardPlayback className="flex-1" />
      ) : timelineMode === 'animation' ? (
        <AnimationTrackEditor className="flex-1" />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 overflow-hidden">
            {/* The scrolling sequence is a keyboard stop of its own (axe:
                scrollable-region-focusable), so it is a named region. */}
            <div
              role="region"
              aria-label="Timeline sequence"
              tabIndex={0}
              className="timeline-scroll-area h-full overflow-auto"
            >
              <div
                className="min-h-full"
                style={{
                  width: `${Math.max(100, zoom * 100)}%`,
                  minWidth: '900px',
                }}
              >
                <TimeRuler
                  totalDurationMs={totalDurationMs}
                  playRange={activeSequence?.playRange ?? null}
                  zoom={zoom}
                  onSeek={seekTo}
                />

                {storyboardScenes.length > 0 ? (
                  <div className="relative flex h-10 items-center gap-2 border-b border-border bg-elevated/30 px-2">
                    {storyboardScenes
                      .slice()
                      .sort((left, right) => left.orderIndex - right.orderIndex)
                      .map((scene, index) => {
                        const width = 100 / storyboardScenes.length;
                        return (
                          <button
                            key={scene.id}
                            type="button"
                            onClick={() => setActiveScene(scene.id)}
                            className={cn(
                              'absolute top-1 h-8 overflow-hidden rounded-md border px-2 text-left transition',
                              activeSceneId === scene.id
                                ? 'border-accent-primary bg-accent-primary-muted text-accent-primary'
                                : 'border-border bg-surface/80 text-text-muted hover:text-text-primary',
                            )}
                            style={{
                              left: `${index * width}%`,
                              width: `${Math.max(width - 0.6, 6)}%`,
                            }}
                            aria-label={`Scene: ${scene.name}`}
                            title={scene.name}
                          >
                            <span className="mono-label block truncate">{scene.name}</span>
                          </button>
                        );
                      })}
                  </div>
                ) : null}

                <div role="group" aria-label="Timeline tracks" className="relative">
                  <TrackPlayhead totalDurationMs={totalDurationMs} />

                  {sequenceTracks.length === 0 ? (
                    // The one empty state for the timeline: the track list
                    // below holds only its Add track button.
                    <EmptyState
                      title={activeSequence ? 'No tracks yet' : 'No project open'}
                      description={
                        activeSequence
                          ? 'Add a track to start editing.'
                          : 'Open or create a project to edit its timeline.'
                      }
                      size="compact"
                      className="h-auto border-b border-border"
                    />
                  ) : (
                    sequenceTracks.map((track) => {
                      const clips = clipsByTrackId.get(track.id) ?? [];
                      const isTrackActive = (activeClip?.trackId ?? selectedTrackId) === track.id;

                      return (
                        <div
                          key={track.id}
                          className={cn(
                            'relative border-b border-border',
                            track.hidden ? 'bg-canvas/40' : 'bg-canvas/70',
                          )}
                          style={{ height: TRACK_HEIGHT }}
                          onDoubleClick={(event) => handleTrackInsert(event, track)}
                        >
                          <div
                            className={cn(
                              'pointer-events-none absolute left-3 top-2 z-20 inline-flex max-w-[180px] items-center gap-1.5 rounded-md border px-2 py-1 shadow-sm backdrop-blur-sm',
                              isTrackActive
                                ? 'border-accent-primary-border bg-accent-primary-muted'
                                : 'border-border bg-surface/85',
                            )}
                          >
                            <span className="data-mono text-text-primary">
                              {track.kind === 'audio' ? 'A' : track.kind === 'video' ? 'V' : 'I'}
                              {track.orderIndex + 1}
                            </span>
                            <span
                              className={cn(
                                'type-caption truncate',
                                isTrackActive && 'text-accent-primary',
                              )}
                            >
                              {track.name}
                            </span>
                          </div>

                          {track.hidden ? (
                            <div className="flex h-full items-center justify-center mono-label text-text-muted">
                              Hidden track
                            </div>
                          ) : (
                            <div className="relative h-full px-2">
                              {clips.map((clip) => {
                                const mediaAsset = mediaLookup.get(clip.mediaAssetId) ?? null;
                                const sourceScene = clip.sceneId ? sceneLookup.get(clip.sceneId) ?? null : null;

                                return (
                                  <TimelineClipBlock
                                    key={clip.id}
                                    clip={clip}
                                    mediaAsset={mediaAsset}
                                    sceneName={sourceScene?.name ?? null}
                                    isPlaceholder={isStoryboardPlaceholderAsset(mediaAsset)}
                                    totalDurationMs={totalDurationMs}
                                    selected={activeTimelineClipId === clip.id}
                                    activeRetakeRangeId={activeTimelineRetakeRangeId}
                                    draftRetakeRange={
                                      retakeDraftRange?.clipId === clip.id ? retakeDraftRange : null
                                    }
                                    onSelect={() => {
                                      setSelectedTrackId(track.id);
                                      setActiveTimelineClip(clip.id);
                                    }}
                                  />
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
            <ZoomControls zoom={zoom} onZoomChange={setZoom} className="absolute right-4 top-0.5 z-40" />
          </div>

          {/* The tool row: what the selection allows on the left, the panes
              and the sequence output on the right. Groups that cannot apply
              are left out rather than shown disabled. */}
          <div
            className="flex h-10 flex-none items-center gap-3 border-t border-border bg-elevated/60 px-3"
            data-testid="timeline-tool-row"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">{renderToolRowContext()}</div>
            <div className="flex flex-none items-center gap-2">
              <div role="group" aria-label="Timeline panes" className={cn(SEGMENT_GROUP_CLASS, 'flex-nowrap')}>
                <button
                  type="button"
                  onClick={() => setIsTrackSidebarCollapsed((collapsed) => !collapsed)}
                  className={segmentClass(!isTrackSidebarCollapsed, 'px-2')}
                  aria-label={isTrackSidebarCollapsed ? 'Expand track list' : 'Collapse track list'}
                  aria-expanded={!isTrackSidebarCollapsed}
                  title={isTrackSidebarCollapsed ? 'Expand track list' : 'Collapse track list'}
                >
                  Tracks
                </button>
                <button
                  type="button"
                  onClick={() => setIsInspectorCollapsed((collapsed) => !collapsed)}
                  className={segmentClass(!isInspectorCollapsed, 'px-2')}
                  aria-label={isInspectorCollapsed ? 'Expand clip inspector' : 'Collapse clip inspector'}
                  aria-expanded={!isInspectorCollapsed}
                  title={isInspectorCollapsed ? 'Expand clip inspector' : 'Collapse clip inspector'}
                >
                  Inspector
                </button>
              </div>
              <select
                aria-label="Sequence frame rate"
                title="Sequence frame rate: drives frame stepping, timecode and export"
                className={cn(TIMELINE_SELECT_CLASS, 'data-mono w-[5.25rem]')}
                value={sequenceFps}
                onChange={handleFpsChange}
                disabled={!activeSequence}
              >
                {fpsOptions.map((fps) => (
                  <option key={fps} value={fps}>
                    {fps} fps
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsExportDialogOpen(true)}
                disabled={!canExport}
                className={TOOL_BUTTON_CLASS}
                aria-label="Export timeline as MP4"
                title={exportTitle}
                data-testid="timeline-open-export"
              >
                Export MP4
              </button>
            </div>
          </div>

          {showDeckPanes ? (
            <div
              className={cn(
                'grid flex-none border-t border-border bg-panel/95 shadow-inner',
                !isTrackSidebarCollapsed && !isInspectorCollapsed
                  ? 'grid-cols-[minmax(240px,0.4fr)_minmax(0,0.6fr)]'
                  : 'grid-cols-1',
              )}
              style={{ height: DECK_PANES_HEIGHT }}
              data-testid="timeline-details-deck"
            >
              {isTrackSidebarCollapsed ? null : (
                <div
                  className={cn(
                    'flex min-h-0 min-w-0 flex-col overflow-hidden bg-canvas/80',
                    !isInspectorCollapsed ? 'border-r border-border' : null,
                  )}
                  data-testid="timeline-track-sidebar"
                >
                  {/* What goes onto the tracks, and a new track. With no
                      media the picker is left out and the caption says why. */}
                  <div className="flex h-9 flex-none items-center gap-2 border-b border-border px-3">
                    {activeSequence && mediaAssets.length > 0 ? (
                      <>
                        <select
                          aria-label="Media asset for timeline"
                          className={cn(TIMELINE_SELECT_CLASS, 'min-w-0 flex-1 truncate')}
                          value={selectedMediaAsset?.id ?? ''}
                          onChange={(event) => setInsertMediaId(event.target.value)}
                          title={selectedMediaAsset?.name}
                        >
                          {mediaAssets.map((asset) => (
                            <option key={asset.id} value={asset.id}>
                              {asset.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleAddClip}
                          disabled={!selectedMediaAsset}
                          className={TOOL_BUTTON_CLASS}
                          aria-label="Add clip to timeline"
                          title="Add the chosen media to the selected track"
                        >
                          Add clip
                        </button>
                      </>
                    ) : (
                      <p className="type-caption min-w-0 flex-1 truncate">
                        {activeSequence ? 'Import or generate media to add clips.' : null}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={handleAddTrack}
                      disabled={!activeSequence}
                      className={TOOL_BUTTON_CLASS}
                      aria-label="Add track"
                    >
                      Add track
                    </button>
                  </div>
                  {/* A scrolling region must be a keyboard stop of its own: with no
                      tracks it holds nothing, and nothing inside takes focus. */}
                  <div
                    role="region"
                    aria-label="Timeline tracks"
                    tabIndex={0}
                    className="timeline-detail-scroll min-h-0 flex-1 overflow-y-auto"
                  >
                    {sequenceTracks.map((track) => (
                      <TrackHeader
                        key={track.id}
                        track={track}
                        clipCount={clipsByTrackId.get(track.id)?.length ?? 0}
                        isSelected={(activeClip?.trackId ?? selectedTrackId) === track.id}
                        onSelect={() => {
                          setSelectedTrackId(track.id);
                          setActiveTimelineClip(clipsByTrackId.get(track.id)?.[0]?.id ?? null);
                        }}
                        onToggleMute={() => updateTimelineTrack(track.id, { muted: !track.muted })}
                        onToggleSolo={() => updateTimelineTrack(track.id, { solo: !track.solo })}
                        onToggleHidden={() => updateTimelineTrack(track.id, { hidden: !track.hidden })}
                        onToggleLocked={() => updateTimelineTrack(track.id, { locked: !track.locked })}
                        onDelete={() => setTrackDeleteTargetId(track.id)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {isInspectorCollapsed ? null : (
                <TimelineClipInspector
                  className="h-full w-full min-w-0 flex-shrink-0 border-l-0 bg-transparent p-3"
                  onOpenExportDialog={() => setIsExportDialogOpen(true)}
                  exportDisabled={!activeSequence}
                  exportScopeLabel={activeSequence?.playRange ? 'Active Range' : 'Full Sequence'}
                />
              )}
            </div>
          ) : null}
        </div>
      )}

      <TimelineExportDialog
        open={isExportDialogOpen}
        sequenceId={activeSequence?.id ?? null}
        onClose={() => setIsExportDialogOpen(false)}
      />

      <ConfirmDialog
        open={deleteTargetId !== null}
        title="Delete Clip"
        message="Delete the selected clip from the timeline? This keeps the media asset but removes the clip edit."
        confirmLabel="Delete Clip"
        variant="danger"
        onConfirm={() => {
          if (deleteTargetId) {
            deleteTimelineClip(deleteTargetId);
          }
          setDeleteTargetId(null);
        }}
        onCancel={() => setDeleteTargetId(null)}
      />

      <ConfirmDialog
        open={trackDeleteTarget !== null}
        title="Delete Track"
        message={
          trackDeleteTarget
            ? trackDeleteClipCount > 0
              ? `Delete "${trackDeleteTarget.name}" and the ${trackDeleteClipCount} clip${trackDeleteClipCount === 1 ? '' : 's'} on it? Their retake takes go with them. Media assets stay in the library.`
              : `Delete the empty track "${trackDeleteTarget.name}"?`
            : ''
        }
        confirmLabel="Delete Track"
        variant="danger"
        onConfirm={handleConfirmDeleteTrack}
        onCancel={() => setTrackDeleteTargetId(null)}
      />
    </motion.div>
  );
});
