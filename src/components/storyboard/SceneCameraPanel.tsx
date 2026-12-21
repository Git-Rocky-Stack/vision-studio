import { memo, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/appStore';
import { CameraKeyframeEditor } from '@/components/timeline/CameraKeyframeEditor';
import { Button } from '@/components/ui/Button';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { cn } from '@/utils/cn';
import type { CameraKeyframe } from '@/types/project';

/**
 * Camera moves for one storyboard scene.
 *
 * `Scene.camera` has always been part of the model - StoryboardPlayback badges a
 * scene "CAM" once it holds keyframes - but nothing could author them, so the
 * badge could never appear. This panel is the authoring surface: it owns
 * add/select/delete and delegates the per-keyframe values to
 * {@link CameraKeyframeEditor}.
 */

/** Spacing applied when appending a keyframe after the last one. */
const KEYFRAME_STEP_MS = 1000;

/** A new keyframe rests at the neutral camera: no pan, no zoom, no rotation. */
function neutralKeyframe(timeMs: number): CameraKeyframe {
  return {
    id: crypto.randomUUID(),
    time: timeMs,
    pan: { x: 0, y: 0 },
    zoom: 1,
    rotation: 0,
    interpolation: 'linear',
    easingStrength: 0.5,
  };
}

interface SceneCameraPanelProps {
  projectId: string;
  sceneId: string;
  className?: string;
}

export const SceneCameraPanel = memo(function SceneCameraPanel({
  projectId,
  sceneId,
  className,
}: SceneCameraPanelProps) {
  const { projects, updateScene } = useAppStore(
    useShallow((s) => ({ projects: s.projects, updateScene: s.updateScene })),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const scene = projects
    .find((p) => p.id === projectId)
    ?.scenes.find((s) => s.id === sceneId);

  // Always presented in playback order, whatever order the array happens to hold.
  const keyframes = useMemo(
    () => [...(scene?.camera ?? [])].sort((a, b) => a.time - b.time),
    [scene?.camera],
  );

  if (!scene) return null;

  const selected = keyframes.find((kf) => kf.id === selectedId) ?? keyframes[0] ?? null;
  const selectedIndex = selected ? keyframes.indexOf(selected) : -1;

  const commit = (next: CameraKeyframe[]) => {
    updateScene(projectId, sceneId, { camera: next });
  };

  const handleAdd = () => {
    const last = keyframes[keyframes.length - 1];
    const keyframe = neutralKeyframe(last ? last.time + KEYFRAME_STEP_MS : 0);
    commit([...keyframes, keyframe]);
    setSelectedId(keyframe.id);
  };

  const handleChange = (updates: Partial<CameraKeyframe>) => {
    if (!selected) return;
    commit(keyframes.map((kf) => (kf.id === selected.id ? { ...kf, ...updates } : kf)));
  };

  const handleDelete = (id: string) => {
    commit(keyframes.filter((kf) => kf.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  return (
    <div className={cn('rounded-md border border-border bg-surface p-3', className)}>
      <div className="flex items-center gap-2">
        <h3 className="flex-1 type-section">Camera moves</h3>
        <Button type="button" variant="ghost" size="xs" onClick={handleAdd} aria-label="Add camera keyframe">
          Add
        </Button>
      </div>

      {keyframes.length === 0 ? (
        <p className="mt-2 type-caption">
          No camera moves on this scene. Add a keyframe to pan, zoom or rotate across the shot.
        </p>
      ) : (
        <>
          {/* Keyframes as a row of segments by time; Delete acts on the
              selected one, so each keyframe does not carry its own button. */}
          <div className="mt-2 flex items-start justify-between gap-2">
            <ul className={SEGMENT_GROUP_CLASS}>
              {keyframes.map((kf, i) => {
                const isSelected = selected?.id === kf.id;
                const timeLabel = `${(kf.time / 1000).toFixed(1)}s`;
                return (
                  <li key={kf.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(kf.id)}
                      aria-label={`Camera keyframe ${i + 1} at ${timeLabel}`}
                      aria-pressed={isSelected}
                      className={segmentClass(isSelected)}
                    >
                      {/* A time is a value: data face, unit kept lower case. */}
                      <span className="data-mono normal-case">{timeLabel}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {selected ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="flex-shrink-0 hover:text-status-error"
                onClick={() => handleDelete(selected.id)}
                aria-label={`Delete camera keyframe ${selectedIndex + 1}`}
              >
                Delete
              </Button>
            ) : null}
          </div>

          {selected && (
            <div className="mt-3 border-t border-border pt-3">
              <CameraKeyframeEditor keyframe={selected} onChange={handleChange} />
            </div>
          )}
        </>
      )}
    </div>
  );
});
