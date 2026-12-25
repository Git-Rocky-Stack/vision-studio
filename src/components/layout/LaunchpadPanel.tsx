import { memo, useMemo } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';
import { resolveAssetThumbnail, viewerItemIdForAsset } from '@/features/assets/assetRecords';
import type { ActiveSubMode, ActiveTab } from '@/types/navigation';

/**
 * Launchpad - the entry surface of the Generate workspace.
 *
 * Everything here is drawn from state the app already holds: the real asset
 * library for recent renders and the real project list for storyboards. It adds
 * no data of its own, and every control performs a navigation the app already
 * supports, so nothing on this screen is decorative.
 */

/** Recent renders shown in the strip. */
const RECENT_LIMIT = 8;
/** Projects listed before the list is truncated. */
const PROJECT_LIMIT = 6;

interface QuickAction {
  id: string;
  label: string;
  hint: string;
  tab: ActiveTab;
  subMode: ActiveSubMode;
}

const QUICK_ACTIONS: QuickAction[] = [
  {
    id: 'generate',
    label: 'New generation',
    hint: 'Full control over prompt, model and sampler',
    tab: 'generate',
    subMode: 'generate',
  },
  {
    id: 'quick',
    label: 'Quick generate',
    hint: 'Prompt in, image out',
    tab: 'generate',
    subMode: 'quick',
  },
  {
    id: 'batch',
    label: 'Batch run',
    hint: 'One image for each prompt in a list',
    tab: 'generate',
    subMode: 'batch',
  },
  {
    id: 'storyboard',
    label: 'Storyboard',
    hint: 'Plan scenes, characters and shots',
    tab: 'story',
    subMode: 'storyboard',
  },
];

export const LaunchpadPanel = memo(function LaunchpadPanel() {
  const {
    assetLibrary,
    projects,
    setActiveTab,
    setActiveSubMode,
    setCenterView,
    setActiveViewerItemId,
    setActiveProject,
    createProject,
  } = useAppStore(
    useShallow((s) => ({
      assetLibrary: s.assetLibrary,
      projects: s.projects,
      setActiveTab: s.setActiveTab,
      setActiveSubMode: s.setActiveSubMode,
      setCenterView: s.setCenterView,
      setActiveViewerItemId: s.setActiveViewerItemId,
      setActiveProject: s.setActiveProject,
      createProject: s.createProject,
    })),
  );

  const recent = useMemo(
    () =>
      [...assetLibrary]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, RECENT_LIMIT),
    [assetLibrary],
  );

  const runQuickAction = (action: QuickAction) => {
    setActiveTab(action.tab);
    setActiveSubMode(action.subMode);
    if (action.tab === 'generate') setCenterView('canvas');
  };

  const openInViewer = (assetId: string) => {
    setActiveViewerItemId(viewerItemIdForAsset(assetId));
    setCenterView('viewer');
  };

  const openProject = (projectId: string) => {
    setActiveProject(projectId);
    setActiveTab('story');
    setActiveSubMode('storyboard');
  };

  const startProject = () => {
    const project = createProject('Untitled Project');
    openProject(project.id);
  };

  return (
    <div className="h-full overflow-y-auto bg-void">
      <div className="mx-auto flex max-w-4xl flex-col gap-8 p-6">
        {/* Quick actions */}
        <section aria-labelledby="launchpad-start">
          <h2 id="launchpad-start" className="type-section">
            Start
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {QUICK_ACTIONS.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => runQuickAction(action)}
                className={cn(
                  'raised-panel flex min-w-0 flex-col items-start gap-1 rounded-md p-3 text-left transition',
                  'hover:border-border-hover hover:shadow-accent-subtle',
                )}
              >
                <span className="mono-label block max-w-full truncate text-text-primary">{action.label}</span>
                <span className="type-caption block">{action.hint}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Recent renders */}
        <section aria-labelledby="launchpad-recent">
          <h2 id="launchpad-recent" className="type-section">
            Recent renders
          </h2>
          {recent.length === 0 ? (
            <EmptyState
              size="compact"
              title="No renders yet"
              description="Generated images and videos appear here."
              className="mt-3 h-auto items-start px-0 text-left"
            />
          ) : (
            <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-3">
              {recent.map((asset) => (
                <li key={asset.id}>
                  <button
                    type="button"
                    onClick={() => openInViewer(asset.id)}
                    aria-label={`Open ${asset.name}`}
                    title={asset.prompt || asset.name}
                    className={cn(
                      'group block w-full overflow-hidden rounded-md border border-border bg-canvas transition',
                      'hover:border-border-hover',
                    )}
                  >
                    <span className="block aspect-square overflow-hidden bg-void">
                      <img
                        src={resolveAssetThumbnail(asset)}
                        alt={asset.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                    </span>
                    <span className="type-caption block truncate px-2 py-1">{asset.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Projects */}
        <section aria-labelledby="launchpad-projects">
          <div className="flex items-center gap-3">
            <h2 id="launchpad-projects" className="type-section">
              Projects
            </h2>
            <Button variant="secondary" size="xs" className="ml-auto" onClick={startProject}>
              New project
            </Button>
          </div>

          {projects.length === 0 ? (
            <p className="type-caption mt-3">No projects yet. A project holds the scenes, characters and shots of one story.</p>
          ) : (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {projects.slice(0, PROJECT_LIMIT).map((project) => (
                <li key={project.id}>
                  <button
                    type="button"
                    onClick={() => openProject(project.id)}
                    aria-label={`Open project ${project.name}`}
                    title={project.name}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2 text-left transition',
                      'hover:border-border-hover hover:bg-elevated',
                    )}
                  >
                    <span className="min-w-0 truncate text-text-primary">{project.name}</span>
                    <span className="data-mono flex-shrink-0 text-text-muted">
                      {project.scenes.length} {project.scenes.length === 1 ? 'scene' : 'scenes'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
});
