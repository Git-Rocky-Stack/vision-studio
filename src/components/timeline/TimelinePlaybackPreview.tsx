import { memo, useEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { resolveSequenceComposition, resolveTimelinePlayRange } from '@/features/timeline/sequenceComposition';
import { resolveStoryboardPlayRange } from '@/features/timeline/storyboardPlayback';
import { Led } from '@/components/hardware';
import { EmptyState } from '@/components/ui/EmptyState';
import { resolveMediaSourceUrl } from '@/components/ui/MediaPreview';
import { TimelineRetakeCompare } from '@/components/timeline/TimelineRetakeCompare';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';
import { formatTimecode } from '@/features/timeline/timecode';
import type { TimelineCompositionLayer } from '@/types/timeline';

interface TimelinePlaybackPreviewProps {
  className?: string;
}

function findById<T extends { id: string }>(items: T[], id: string | null | undefined) {
  return id ? items.find((item) => item.id === id) ?? null : null;
}

function toPercent(fraction: number) {
  return `${Math.round(fraction * 10_000) / 100}%`;
}

/**
 * A layer's opacity plus its transition: a wipe's reveal clips the layer
 * between two vertical edges, a zoom scales it about the frame centre. The
 * export renders the same layer fields the same way.
 */
function layerStyle(layer: TimelineCompositionLayer): CSSProperties {
  const style: CSSProperties = { opacity: layer.opacity };
  if (layer.insetLeft !== undefined || layer.insetRight !== undefined) {
    style.clipPath = `inset(0 ${toPercent(layer.insetRight ?? 0)} 0 ${toPercent(layer.insetLeft ?? 0)})`;
  }
  if (layer.scale !== undefined && layer.scale !== 1) {
    style.transform = `scale(${layer.scale})`;
  }
  return style;
}

export const TimelinePlaybackPreview = memo(function TimelinePlaybackPreview({
  className,
}: TimelinePlaybackPreviewProps) {
  const {
    activeProjectId,
    activeTimelineSequenceId,
    currentTime,
    mediaAssets,
    clipRetakeTakes,
    playState,
    projects,
    setActiveTimelineClip,
    timelineClips,
    timelineLoop,
    timelineMode,
    timelineSequences,
    timelineTracks,
  } = useAppStore(
    useShallow((state) => ({
      activeProjectId: state.activeProjectId,
      activeTimelineSequenceId: state.activeTimelineSequenceId,
      currentTime: state.currentTime,
      mediaAssets: state.mediaAssets,
      clipRetakeTakes: state.clipRetakeTakes,
      playState: state.playState,
      projects: state.projects,
      setActiveTimelineClip: state.setActiveTimelineClip,
      timelineClips: state.timelineClips,
      timelineLoop: state.timelineLoop,
      timelineMode: state.timelineMode,
      timelineSequences: state.timelineSequences,
      timelineTracks: state.timelineTracks,
    })),
  );

  const activeProject = useMemo(
    () => findById(projects, activeProjectId),
    [activeProjectId, projects],
  );
  const activeSequence = useMemo(
    () =>
      findById(timelineSequences, activeTimelineSequenceId) ??
      findById(timelineSequences, activeProject?.timelineSequenceId ?? null),
    [activeProject?.timelineSequenceId, activeTimelineSequenceId, timelineSequences],
  );
  const sequenceTracks = useMemo(
    () =>
      activeSequence
        ? timelineTracks
            .filter((track) => track.sequenceId === activeSequence.id)
            .sort((left, right) => left.orderIndex - right.orderIndex)
        : [],
    [activeSequence, timelineTracks],
  );
  const sequenceTrackIds = useMemo(
    () => new Set(sequenceTracks.map((track) => track.id)),
    [sequenceTracks],
  );
  const sequenceClips = useMemo(
    () => timelineClips.filter((clip) => sequenceTrackIds.has(clip.trackId)),
    [sequenceTrackIds, timelineClips],
  );
  const frame = useMemo(
    () =>
      activeSequence
        ? resolveSequenceComposition({
            sequence: activeSequence,
            tracks: sequenceTracks,
            clips: sequenceClips,
            clipRetakeTakes,
            mediaAssets,
            timeMs: currentTime,
          })
        : null,
    [activeSequence, clipRetakeTakes, currentTime, mediaAssets, sequenceClips, sequenceTracks],
  );
  const playRange = useMemo(
    () => (activeSequence ? resolveTimelinePlayRange(activeSequence) : null),
    [activeSequence],
  );
  const effectiveFps = activeSequence?.fps ?? 24;
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});
  const sequenceAudioClips = useMemo(() => {
    const mediaAssetById = new Map(mediaAssets.map((asset) => [asset.id, asset]));
    return sequenceClips
      .map((clip) => {
        const mediaAsset = mediaAssetById.get(clip.mediaAssetId);
        return mediaAsset?.type === 'audio' ? { clip, mediaAsset } : null;
      })
      .filter((entry): entry is { clip: typeof sequenceClips[number]; mediaAsset: typeof mediaAssets[number] } => Boolean(entry));
  }, [mediaAssets, sequenceClips]);
  const soloAudioTrackCount = useMemo(
    () => sequenceTracks.filter((track) => track.kind === 'audio' && track.solo && !track.muted).length,
    [sequenceTracks],
  );

  useEffect(() => {
    if (!frame) {
      return;
    }

    for (const layer of frame.layers) {
      if (layer.mediaType !== 'video') {
        continue;
      }

      const element = videoRefs.current[layer.clipId];
      if (!element) {
        continue;
      }

      const nextTimeSeconds = layer.sourceTimeMs / 1000;
      if (Math.abs(element.currentTime - nextTimeSeconds) > 0.03) {
        try {
          element.currentTime = nextTimeSeconds;
        } catch {
          // Ignore seek errors while metadata is still loading.
        }
      }
    }
  }, [frame]);

  useEffect(() => {
    const activeAudioLayers = new Map((frame?.audioLayers ?? []).map((layer) => [layer.clipId, layer]));

    for (const [clipId, element] of Object.entries(audioRefs.current)) {
      if (!element) {
        continue;
      }

      const layer = activeAudioLayers.get(clipId);
      if (!layer) {
        element.pause();
        continue;
      }

      const nextTimeSeconds = layer.sourceTimeMs / 1000;
      if (Math.abs(element.currentTime - nextTimeSeconds) > 0.05) {
        try {
          element.currentTime = nextTimeSeconds;
        } catch {
          // Ignore seek errors while metadata is still loading.
        }
      }

      element.volume = Math.max(0, Math.min(1, layer.gain));
      element.muted = layer.gain <= 0;

      if (playState === 'playing') {
        void element.play().catch(() => {
          // Ignore autoplay rejections in the preview surface.
        });
      } else {
        element.pause();
      }
    }
  }, [frame, playState]);

  useEffect(() => {
    // The registry object lives as long as the component (the ref callbacks
    // fill it in place), so the unmount cleanup holds it directly.
    const voices = audioRefs.current;
    return () => {
      for (const element of Object.values(voices)) {
        element?.pause();
      }
    };
  }, []);

  // The one playback clock. Story mode plays its scenes back to back, so it
  // runs on the storyboard's range (and needs no sequence); every other mode
  // runs on the sequence's play range.
  useEffect(() => {
    if (playState !== 'playing' || (!activeSequence && timelineMode !== 'storyboard')) {
      return;
    }

    let animationFrameId = 0;
    let previousTimestamp = 0;
    let accumulatorMs = 0;

    const tick = (timestamp: number) => {
      const state = useAppStore.getState();
      const liveProject = findById(state.projects, state.activeProjectId);
      const liveSequence =
        findById(state.timelineSequences, state.activeTimelineSequenceId) ??
        findById(state.timelineSequences, liveProject?.timelineSequenceId ?? null);
      const playsStoryboard = state.timelineMode === 'storyboard';

      if ((!liveSequence && !playsStoryboard) || state.playState !== 'playing') {
        return;
      }

      if (!previousTimestamp) {
        previousTimestamp = timestamp;
        animationFrameId = window.requestAnimationFrame(tick);
        return;
      }

      const elapsedMs = (timestamp - previousTimestamp) * Math.max(0.1, state.timelineSpeed);
      previousTimestamp = timestamp;
      accumulatorMs += elapsedMs;

      const frameDurationMs = 1000 / Math.max(1, liveSequence?.fps || effectiveFps);
      if (accumulatorMs >= frameDurationMs) {
        const framesToAdvance = Math.floor(accumulatorMs / frameDurationMs);
        accumulatorMs -= framesToAdvance * frameDurationMs;

        const range =
          playsStoryboard || !liveSequence
            ? resolveStoryboardPlayRange(liveProject?.scenes ?? [])
            : resolveTimelinePlayRange(liveSequence);
        const loopSpanMs = Math.max(range.durationMs, frameDurationMs);
        let nextTime = state.currentTime + framesToAdvance * frameDurationMs;

        if (nextTime >= range.endMs) {
          if (state.timelineLoop && range.durationMs > 0) {
            nextTime = range.startMs + ((nextTime - range.startMs) % loopSpanMs);
          } else {
            state.seekTo(range.endMs);
            state.timelinePause();
            return;
          }
        }

        state.seekTo(nextTime);
      }

      animationFrameId = window.requestAnimationFrame(tick);
    };

    animationFrameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [activeSequence, effectiveFps, playState, timelineMode]);

  if (!activeSequence || !playRange) {
    return (
      <div
        data-testid="timeline-playback-preview"
        className={cn(
          'flex h-full min-h-0 items-center justify-center rounded-t-sm border-b border-border bg-surface/70 p-6',
          className,
        )}
      >
        <EmptyState
          title="Sequence preview unavailable"
          description="Open a project with a timeline to preview it here."
        />
      </div>
    );
  }

  // An empty timeline is where every project starts, and the centre surface
  // already says how to fill it. Nothing under the playhead is only worth a
  // warning once the timeline has clips to miss.
  const primaryIssue =
    frame?.issues.find((issue) => issue.code !== 'no-active-clip' || sequenceClips.length > 0) ??
    null;

  return (
    <div
      data-testid="timeline-playback-preview"
      className={cn('flex h-full min-h-0 flex-col overflow-hidden bg-void', className)}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border bg-elevated/75 px-4 py-2">
        <div className="min-w-0">
          <p className="truncate type-section" title={activeSequence.name}>{activeSequence.name}</p>
          <p className="mt-0.5 data-mono text-text-muted">
            {formatTimecode(frame?.resolvedTimeMs ?? currentTime, effectiveFps)} / {formatTimecode(playRange.endMs, effectiveFps)}
          </p>
        </div>

        <div className="flex flex-shrink-0 items-center gap-2 mono-label text-text-muted">
          <span className="rounded-full border border-border bg-surface px-2 py-1">
            {effectiveFps} fps
          </span>
          <span
            className={cn(
              'rounded-full border border-border bg-surface px-2 py-1',
              timelineLoop && 'text-accent-primary',
            )}
          >
            {timelineLoop ? 'Loop on' : 'Loop off'}
          </span>
          {sequenceAudioClips.length > 0 ? (
            <span className="rounded-full border border-border bg-surface px-2 py-1">
              {frame?.audioLayers.length ?? 0} audio
            </span>
          ) : null}
          {soloAudioTrackCount > 0 ? (
            <span className="rounded-full border border-border bg-surface px-2 py-1">
              Solo {soloAudioTrackCount}
            </span>
          ) : null}
          {frame?.transition.kind !== 'cut' ? (
            <span className="rounded-full border border-border bg-surface px-2 py-1">
              {frame?.transition.kind} {Math.round((frame?.transition.progress ?? 0) * 100)}%
            </span>
          ) : null}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden bg-void">
        {frame && frame.layers.length > 0 ? (
          <>
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,var(--color-sheen-medium),transparent_55%)]" />
            <div className="flex h-full items-center justify-center px-6 py-5">
              <div className="relative aspect-video h-full max-h-full w-full max-w-6xl overflow-hidden rounded-sm border border-border bg-black shadow-overlay">
                {frame.layers.map((layer, index) => {
                  const resolvedSource = resolveMediaSourceUrl(layer.sourcePath);
                  const resolvedPoster = resolveMediaSourceUrl(layer.posterUrl);

                  return (
                    <button
                      key={`${layer.clipId}-${index}`}
                      type="button"
                      className="absolute inset-0 block h-full w-full overflow-hidden bg-black text-left transition"
                      style={layerStyle(layer)}
                      onClick={() => setActiveTimelineClip(layer.clipId)}
                      aria-label={`Timeline playback layer ${index + 1}`}
                      data-testid={`timeline-playback-layer-${index + 1}`}
                    >
                      {layer.mediaType === 'video' ? (
                        <video
                          ref={(element) => {
                            videoRefs.current[layer.clipId] = element;
                          }}
                          src={resolvedSource ?? undefined}
                          poster={resolvedPoster ?? undefined}
                          muted
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <img
                          src={resolvedSource ?? undefined}
                          alt={`Timeline playback layer ${index + 1}`}
                          className="h-full w-full object-contain"
                          draggable={false}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap items-center gap-2">
              {frame.layers.map((layer) => (
                <span
                  key={layer.clipId}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-void/80 px-2 py-1 text-text-body backdrop-blur-sm"
                >
                  <span className="mono-label text-text-muted">{layer.mediaType === 'video' ? 'Video' : 'Image'}</span>
                  <span className="data-mono">{layer.clipId}</span>
                </span>
              ))}
            </div>
          </>
        ) : frame && frame.audioLayers.length > 0 ? (
          <EmptyState
            title="Audio-only playback"
            description={`${frame.audioLayers.length} audio layer${frame.audioLayers.length === 1 ? '' : 's'} playing at the playhead, with no picture.`}
          />
        ) : (
          <EmptyState
            title="No active program output"
            description="Add clips to the timeline, then move the playhead over them to preview."
          />
        )}

        {primaryIssue ? (
          <div className="absolute right-4 top-4 max-w-sm rounded-xl border border-status-warning/40 bg-void/90 px-3 py-2 shadow-overlay backdrop-blur-sm">
            <p className="flex items-center gap-2 mono-label text-status-warning">
              <Led color="cue" />
              Playback warning
            </p>
            <p className="mt-1 type-caption">{primaryIssue.message}</p>
          </div>
        ) : null}

        <TimelineRetakeCompare />

        <div className="hidden" aria-hidden="true">
          {sequenceAudioClips.map(({ clip, mediaAsset }) => {
            const resolvedSource = resolveMediaSourceUrl(mediaAsset.path);

            return (
              // Hidden mixer voices for the timeline's audio clips (aria-hidden):
              // user audio has no caption files, and these are never presented.
              // eslint-disable-next-line jsx-a11y-x/media-has-caption -- hidden playback voices, no captions exist
              <audio
                key={clip.id}
                ref={(element) => {
                  audioRefs.current[clip.id] = element;
                }}
                src={resolvedSource ?? undefined}
                preload="auto"
                data-testid={`timeline-playback-audio-${clip.id}`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
});
