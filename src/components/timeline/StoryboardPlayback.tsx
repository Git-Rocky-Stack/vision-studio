import { memo, useMemo, useCallback } from 'react';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { OnionSkinOverlay } from '@/components/timeline/OnionSkinOverlay';
import { fieldClass } from '@/components/ui/field';
import { orderStoryboardScenes, storyboardSceneDurationMs } from '@/features/timeline/storyboardPlayback';

/** A transport word button: Back, Next, Stop. Words only, no glyphs. */
const TRANSPORT_BUTTON_CLASS =
  'mono-label h-7 px-2 rounded-md text-text-body hover:bg-elevated hover:text-text-primary transition';

// ---------------------------------------------------------------------------
// StoryboardPlayback - Scene-based timeline view with playback controls
// Renders when timelineMode === 'storyboard'
// ---------------------------------------------------------------------------

interface StoryboardPlaybackProps {
  className?: string;
}

export const StoryboardPlayback = memo(function StoryboardPlayback({
  className,
}: StoryboardPlaybackProps) {
  // -- Store selectors ----------------------------------------------------
  const projects = useAppStore((s) => s.projects);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const setActiveScene = useAppStore((s) => s.setActiveScene);
  const playState = useAppStore((s) => s.playState);
  const currentTime = useAppStore((s) => s.currentTime);
  const timelineLoop = useAppStore((s) => s.timelineLoop);
  const timelineSpeed = useAppStore((s) => s.timelineSpeed);
  const timelinePlay = useAppStore((s) => s.timelinePlay);
  const timelinePause = useAppStore((s) => s.timelinePause);
  const timelineStop = useAppStore((s) => s.timelineStop);
  const seekTo = useAppStore((s) => s.seekTo);
  const toggleTimelineLoop = useAppStore((s) => s.toggleTimelineLoop);
  const setTimelineSpeed = useAppStore((s) => s.setTimelineSpeed);
  const onionSkinEnabled = useAppStore((s) => s.onionSkinEnabled);
  const onionSkinFrameCount = useAppStore((s) => s.onionSkinFrameCount);
  const onionSkinOpacity = useAppStore((s) => s.onionSkinOpacity);
  const onionSkinDirection = useAppStore((s) => s.onionSkinDirection);
  const setOnionSkinFrameCount = useAppStore((s) => s.setOnionSkinFrameCount);
  const setOnionSkinOpacity = useAppStore((s) => s.setOnionSkinOpacity);
  const setOnionSkinDirection = useAppStore((s) => s.setOnionSkinDirection);

  // -- Derived data -------------------------------------------------------
  const activeProject = projects.find((p) => p.id === activeProjectId);
  // A sorted copy: sorting the store's array in place would mutate state.
  const scenes = useMemo(
    () => orderStoryboardScenes(activeProject?.scenes ?? []),
    [activeProject?.scenes]
  );

  // Index of the scene the playhead is currently over
  const currentSceneIndex = useMemo(() => {
    let accumulated = 0;
    for (let i = 0; i < scenes.length; i++) {
      const sceneDuration = storyboardSceneDurationMs(scenes[i]);
      if (currentTime < accumulated + sceneDuration) return i;
      accumulated += sceneDuration;
    }
    return scenes.length - 1;
  }, [currentTime, scenes]);

  /**
   * Real thumbnails for the onion-skin ghosts, in scene order. A scene with no
   * thumbnail contributes an empty slot so neighbour offsets stay aligned to
   * the scene index; the overlay drops the blanks rather than ghosting nothing.
   */
  const sceneThumbnails = useMemo(
    () => scenes.map((scene) => scene.thumbnail ?? ''),
    [scenes],
  );

  // -- Handlers -----------------------------------------------------------

  const handleSceneClick = useCallback(
    (sceneId: string, index: number) => {
      setActiveScene(sceneId);
      let seekTime = 0;
      for (let i = 0; i < index; i++) {
        seekTime += storyboardSceneDurationMs(scenes[i]);
      }
      seekTo(seekTime);
    },
    [scenes, setActiveScene, seekTo]
  );

  const handleStepForward = useCallback(() => {
    const nextIdx = Math.min(currentSceneIndex + 1, scenes.length - 1);
    if (nextIdx !== currentSceneIndex) {
      handleSceneClick(scenes[nextIdx].id, nextIdx);
    }
  }, [currentSceneIndex, scenes, handleSceneClick]);

  const handleStepBack = useCallback(() => {
    const prevIdx = Math.max(currentSceneIndex - 1, 0);
    if (prevIdx !== currentSceneIndex) {
      handleSceneClick(scenes[prevIdx].id, prevIdx);
    }
  }, [currentSceneIndex, scenes, handleSceneClick]);

  // -- Empty state --------------------------------------------------------

  if (scenes.length === 0) {
    return (
      <EmptyState
        title="No scenes yet"
        description="Add scenes to the project to play them back here."
        className={className}
      />
    );
  }

  // -- Render -------------------------------------------------------------

  return (
    <div className={cn('flex flex-col h-full', className)}>
      {/* -- Transport bar -------------------------------------------------- */}
      <div className="flex items-center gap-2 px-2 py-1 border-b border-border bg-elevated/50 flex-shrink-0">
        {/* Step back */}
        <button
          type="button"
          onClick={handleStepBack}
          className={TRANSPORT_BUTTON_CLASS}
          aria-label="Previous scene"
          title="Previous scene"
        >
          Back
        </button>

        {/* Play / Pause */}
        <Button
          type="button"
          variant={playState === 'playing' ? 'primary' : 'secondary'}
          size="xs"
          onClick={() => {
            if (playState === 'playing') timelinePause();
            else timelinePlay();
          }}
          className="min-w-[3.5rem]"
          aria-label={playState === 'playing' ? 'Pause' : 'Play'}
          aria-pressed={playState === 'playing'}
        >
          {playState === 'playing' ? 'Pause' : 'Play'}
        </Button>

        {/* Step forward */}
        <button
          type="button"
          onClick={handleStepForward}
          className={TRANSPORT_BUTTON_CLASS}
          aria-label="Next scene"
          title="Next scene"
        >
          Next
        </button>

        {/* Stop */}
        <button
          type="button"
          onClick={() => timelineStop()}
          className={TRANSPORT_BUTTON_CLASS}
          aria-label="Stop"
          title="Stop"
        >
          Stop
        </button>

        <div className="w-px h-4 bg-border" />

        {/* Loop toggle */}
        <button
          type="button"
          onClick={toggleTimelineLoop}
          className={segmentClass(timelineLoop)}
          aria-label="Toggle loop"
          aria-pressed={timelineLoop}
          title="Loop"
        >
          Loop
        </button>

        <div className="w-px h-4 bg-border" />

        {/* Speed control */}
        <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="Playback speed">
          {[0.5, 1, 2].map((speed) => (
            <button
              key={speed}
              type="button"
              onClick={() => setTimelineSpeed(speed)}
              className={segmentClass(timelineSpeed === speed)}
              aria-label={`Speed ${speed}x`}
              aria-pressed={timelineSpeed === speed}
            >
              {speed}x
            </button>
          ))}
        </div>

        {onionSkinEnabled && (
          <>
            <div className="w-px h-4 bg-border" />
            <div className="flex items-center gap-2">
              <label htmlFor="onion-skin-frames" className="mono-label text-text-muted">
                Frames
              </label>
              <input
                id="onion-skin-frames"
                type="number"
                min={1}
                max={5}
                step={1}
                value={onionSkinFrameCount}
                onChange={(e) => {
                  const next = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(next)) setOnionSkinFrameCount(Math.min(5, Math.max(1, next)));
                }}
                aria-label="Onion skin frames"
                className="w-12 rounded-md border border-border bg-canvas px-1 py-0.5 data-mono text-text-primary"
              />
              <label htmlFor="onion-skin-opacity" className="mono-label text-text-muted">
                Opacity
              </label>
              <input
                id="onion-skin-opacity"
                type="range"
                min={5}
                max={100}
                step={5}
                value={Math.round(onionSkinOpacity * 100)}
                onChange={(e) => {
                  const next = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(next)) setOnionSkinOpacity(next / 100);
                }}
                aria-label="Onion skin opacity"
                className="w-20"
              />
              <label htmlFor="onion-skin-direction" className="sr-only">
                Onion skin direction
              </label>
              <select
                id="onion-skin-direction"
                value={onionSkinDirection}
                onChange={(e) =>
                  setOnionSkinDirection(e.target.value as 'prev' | 'next' | 'both')
                }
                aria-label="Onion skin direction"
                className={fieldClass('compact')}
              >
                <option value="both">Both</option>
                <option value="prev">Previous</option>
                <option value="next">Next</option>
              </select>
            </div>
          </>
        )}

        <div className="flex-1" />

        {/* Scene counter */}
        <span className="data-mono text-text-muted">
          {currentSceneIndex + 1} of {scenes.length}
        </span>
      </div>

      {/* -- Scene strip --------------------------------------------------- */}
      <div className="flex-1 overflow-x-auto scrollbar-hide p-2">
        <div className="flex gap-2 h-full items-stretch">
          {scenes.map((scene, index) => {
            const isActive = index === currentSceneIndex;
            const sceneDuration = storyboardSceneDurationMs(scene);

            return (
              <div key={scene.id} className="flex items-center gap-1 flex-shrink-0">
                {/* Scene card */}
                <button
                  onClick={() => handleSceneClick(scene.id, index)}
                  className={cn(
                    'relative rounded-md border overflow-hidden transition flex-shrink-0',
                    'w-32 h-20',
                    isActive
                      ? 'border-accent-primary ring-1 ring-accent-primary/50'
                      : 'border-border hover:border-border-hover'
                  )}
                  aria-label={`Scene ${index + 1}: ${scene.name}`}
                  aria-pressed={isActive}
                >
                  {/* Thumbnail or placeholder */}
                  {scene.thumbnail ? (
                    <img
                      src={scene.thumbnail}
                      alt=""
                      className="absolute inset-0 w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-elevated flex items-center justify-center">
                      <span className="data-mono text-text-muted">
                        {index + 1}
                      </span>
                    </div>
                  )}

                  {/* Active / default overlay */}
                  <div
                    className={cn(
                      'absolute inset-0 transition',
                      isActive ? 'bg-accent-primary/10' : 'bg-void/20'
                    )}
                  />

                  {/* Scene name label */}
                  <div className="absolute bottom-0 inset-x-0 px-1.5 py-0.5 bg-gradient-to-t from-void/80 to-transparent">
                    <span className="mono-label text-text-primary truncate block" title={scene.name}>
                      {scene.name}
                    </span>
                  </div>

                  {/* Duration badge */}
                  <div className="absolute top-1 right-1 px-1 rounded bg-void/70">
                    <span className="data-mono text-text-muted">
                      {(sceneDuration / 1000).toFixed(1)}s
                    </span>
                  </div>

                  {/* Onion skin: ghosts of the neighbouring scenes, drawn over
                      the active card only so the reference stays where the eye
                      already is. */}
                  {isActive && (
                    <OnionSkinOverlay
                      frames={sceneThumbnails}
                      currentFrameIndex={index}
                    />
                  )}

                  {/* Camera keyframe indicator */}
                  {scene.camera && scene.camera.length > 0 && (
                    <div className="absolute top-1 left-1 px-1 rounded bg-accent-primary/70">
                      <span className="mono-label text-void">Cam</span>
                    </div>
                  )}
                </button>

                {/* Transition indicator between scenes */}
                {index < scenes.length - 1 && (
                  <span
                    className="mono-label text-text-muted flex-shrink-0"
                    title={`Transition: ${scene.transitions?.type || 'cut'}`}
                  >
                    {scene.transitions?.type || 'cut'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
