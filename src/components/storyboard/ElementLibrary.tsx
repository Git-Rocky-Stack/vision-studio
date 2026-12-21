import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { EmptyState } from '@/components/ui/EmptyState';
import { segmentClass } from '@/components/ui/segment';
import { useAppStore } from '@/store/appStore';
import type { ElementType, Scene } from '@/types/project';
import { cn } from '@/utils/cn';

interface ElementLibraryProps {
  projectId: string;
}

function typeLabel(type: ElementType) {
  switch (type) {
    case 'character':
      return 'Character';
    case 'location':
      return 'Location';
    case 'style':
      return 'Style';
    case 'object':
    default:
      return 'Object';
  }
}

function typeAccent(type: ElementType) {
  switch (type) {
    case 'character':
      return 'border-status-success/30 bg-status-success-muted/40 text-status-success';
    case 'location':
      return 'border-accent-primary/30 bg-accent-primary-muted/30 text-accent-primary';
    case 'style':
      return 'border-status-warning-border bg-status-warning-muted text-status-warning';
    case 'object':
    default:
      return 'border-border bg-canvas text-text-body';
  }
}

function countScenesForElement(scenes: Scene[], elementId: string) {
  return scenes.filter((scene) => scene.elementIds?.includes(elementId)).length;
}

export function ElementLibrary({ projectId }: ElementLibraryProps) {
  const { projects, activeSceneId, setActiveScene } = useAppStore(
    useShallow((state) => ({
      projects: state.projects,
      activeSceneId: state.activeSceneId,
      setActiveScene: state.setActiveScene,
    })),
  );

  const project = projects.find((item) => item.id === projectId) ?? null;

  const elements = useMemo(() => {
    if (!project) {
      return [];
    }

    return (project.elements ?? []).map((element) => ({
      element,
      sceneCount: countScenesForElement(project.scenes, element.id),
      linkedScenes: project.scenes.filter((scene) => scene.elementIds?.includes(element.id)),
    }));
  }, [project]);

  if (!project) {
    return null;
  }

  return (
    <div className="flex flex-col border-t border-border">
      <div className="px-4 py-2">
        <div className="flex items-center gap-2">
          <h3 className="type-section">Elements</h3>
          {elements.length > 0 ? (
            <span className="mono-label text-text-muted">{elements.length}</span>
          ) : null}
        </div>
        <p className="mt-1 type-caption">
          Characters, props, locations and style cues shared across scenes.
        </p>
      </div>

      <div className="max-h-[260px] overflow-y-auto px-4 pb-3">
        {elements.length === 0 ? (
          <EmptyState
            title="No Elements yet"
            description="Approved script imports add their characters, props and locations here."
            size="compact"
            className="h-auto"
          />
        ) : (
          // One hairline-split list rather than a stack of bordered cards.
          <ul className="divide-y divide-border">
            {elements.map(({ element, sceneCount, linkedScenes }) => (
              <li key={element.id} className="flex items-start gap-3 py-3">
                {/* The element's own colour swatch: data, not an icon. */}
                <span
                  className="mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full"
                  style={{ backgroundColor: element.color }}
                  aria-hidden="true"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="min-w-0 truncate type-section" title={element.name}>{element.name}</p>
                    <span
                      className={cn(
                        'mono-label rounded-full border px-2 py-0.5',
                        typeAccent(element.type),
                      )}
                    >
                      {typeLabel(element.type)}
                    </span>
                    <span className="mono-label text-text-muted">
                      {sceneCount} scene{sceneCount !== 1 ? 's' : ''}
                    </span>
                    {element.referenceSetIds.length > 0 ? (
                      <span className="mono-label text-text-muted">
                        {element.referenceSetIds.length} reference{element.referenceSetIds.length !== 1 ? 's' : ''}
                      </span>
                    ) : null}
                  </div>

                  {element.description ? (
                    <p className="mt-1 type-caption">{element.description}</p>
                  ) : null}

                  {element.continuityNotes ? (
                    <p className="mt-2 text-text-primary">{element.continuityNotes}</p>
                  ) : null}

                  {linkedScenes.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {linkedScenes.map((scene) => (
                        <button
                          key={`${element.id}-${scene.id}`}
                          type="button"
                          aria-pressed={scene.id === activeSceneId}
                          title={scene.name}
                          onClick={() => setActiveScene(scene.id)}
                          className={segmentClass(scene.id === activeSceneId, 'max-w-full')}
                        >
                          <span className="min-w-0 truncate">{scene.name}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
