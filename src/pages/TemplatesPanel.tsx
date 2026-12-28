import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, PROJECT_TEMPLATES } from '@/store/appStore';
import type { ProjectTemplate } from '@/types/template';
import { reportActionError } from '@/features/notices';
import { parseTemplate, TemplateFileError } from '@/features/templates/parseTemplate';
import { TemplatePreviewModal } from '@/components/templates/TemplatePreviewModal';
import { TemplateCreator } from '@/components/templates/TemplateCreator';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { Led, MonoLabel } from '@/components/hardware';
import { motion, AnimatePresence } from 'framer-motion';
import { formatDimensions } from '@/utils/formatUtils';
import { fieldClass } from '@/components/ui/field';

const categoryLabels: Record<string, string> = {
  youtube: 'YouTube',
  social: 'Social Media',
  marketing: 'Marketing',
  art: 'Art & Creative',
};

type SortBy = 'popular' | 'newest' | 'alpha';
type ViewMode = 'cards' | 'compact';

export function TemplatesPanel() {
  const {
    setActiveTab,
    setCurrentProject,
    userTemplates,
    deleteUserTemplate,
  } = useAppStore(useShallow(s => ({
    setActiveTab: s.setActiveTab,
    setCurrentProject: s.setCurrentProject,
    userTemplates: s.userTemplates,
    deleteUserTemplate: s.deleteUserTemplate,
  })));

  const [selectedCategory, setSelectedCategory] = useState<string | 'all' | 'mine'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('popular');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const [previewTemplate, setPreviewTemplate] = useState<ProjectTemplate | null>(null);
  const [showCreator, setShowCreator] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ProjectTemplate | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  // Real state for the status LED: an import in progress or one that failed
  // to parse, instead of a READY lamp that was lit unconditionally.
  const [importStatus, setImportStatus] = useState<'idle' | 'importing' | 'error'>('idle');

  const allTemplates =
    selectedCategory === 'mine'
      ? userTemplates
      : [...PROJECT_TEMPLATES, ...userTemplates];

  const filteredTemplates = allTemplates
    .filter((t) => {
      if (selectedCategory === 'all' || selectedCategory === 'mine') return true;
      return t.category === selectedCategory;
    })
    .filter(
      (t) =>
        !searchQuery ||
        t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.description.toLowerCase().includes(searchQuery.toLowerCase())
    );

  // Sort
  const sortedTemplates = [...filteredTemplates].sort((a, b) => {
    if (sortBy === 'alpha') return a.name.localeCompare(b.name);
    if (sortBy === 'newest') return (b.isCustom ? 1 : 0) - (a.isCustom ? 1 : 0);
    return 0; // popular - default order
  });

  const handleUseTemplate = (template: ProjectTemplate) => {
    const newProject = {
      id: crypto.randomUUID(),
      name: `${template.name} Project`,
      path: '',
      createdAt: new Date(),
      updatedAt: new Date(),
      template: template,
    };
    setCurrentProject(newProject);
    setActiveTab('generate');
  };

  const handleDeleteTemplate = (templateId: string) => {
    deleteUserTemplate(templateId);
    setDeleteTargetId(null);
  };

  const handleExportTemplate = (template: ProjectTemplate) => {
    const data = JSON.stringify(template, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${template.name.toLowerCase().replace(/\s+/g, '-')}.vst`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportTemplate = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.vst,.json';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      setImportStatus('importing');
      try {
        const template = parseTemplate(JSON.parse(await file.text()));
        useAppStore.getState().addUserTemplate({ ...template, id: crypto.randomUUID() });
        setImportStatus('idle');
      } catch (err) {
        const reason = err instanceof TemplateFileError ? err.message : 'The file could not be read as a template.';
        reportActionError(`Could not import ${file.name}: ${reason}`);
        setImportStatus('error');
      }
    };
    input.click();
  };

  const status: { led: 'play' | 'cue' | 'rec'; label: string } =
    importStatus === 'error'
      ? { led: 'rec', label: 'Import failed' }
      : importStatus === 'importing'
        ? { led: 'cue', label: 'Importing' }
        : sortedTemplates.length === 0
          ? { led: 'cue', label: 'No match' }
          : {
              led: 'play',
              label: `${sortedTemplates.length} template${sortedTemplates.length === 1 ? '' : 's'}`,
            };

  // Short labels so the six filters sit in one even 3 x 2 bank in the dock.
  const CATEGORY_TABS: { id: string; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'youtube', label: 'YouTube' },
    { id: 'social', label: 'Social' },
    { id: 'marketing', label: 'Marketing' },
    { id: 'art', label: 'Art' },
    { id: 'mine', label: 'Mine' },
  ];

  const openCreator = () => {
    setEditingTemplate(null);
    setShowCreator(true);
  };

  return (
    <div className="flex h-full flex-col gap-3 bg-void p-3" data-testid="templates-panel">
      <h1 className="sr-only">Templates</h1>

      {/* -- Control deck ------------------------------------------------ */}
      <div className="raised-panel relative flex flex-shrink-0 flex-col gap-3 p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2" role="status">
            <Led color={status.led} className="shrink-0" />
            <span className="mono-label truncate text-text-body">{status.label}</span>
          </span>
          <Button variant="primary" size="sm" onClick={openCreator} className="shrink-0">
            Create Template
          </Button>
        </div>

        <input
          type="search"
          aria-label="Search templates"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search templates"
          className="recessed-well w-full px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary [&::-webkit-search-cancel-button]:appearance-none"
        />

        <div className="flex items-center justify-between gap-3">
          <label className="flex min-w-0 items-center gap-2">
            <span className="mono-label text-text-muted">Sort</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className={fieldClass('compact', 'min-w-0')}
              aria-label="Sort templates"
            >
              <option value="popular">Popular</option>
              <option value="newest">Newest</option>
              <option value="alpha">Name</option>
            </select>
          </label>

          <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="View">
            <button
              type="button"
              className={segmentClass(viewMode === 'cards')}
              aria-pressed={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
              aria-label="Card view"
            >
              Cards
            </button>
            <button
              type="button"
              className={segmentClass(viewMode === 'compact')}
              aria-pressed={viewMode === 'compact'}
              onClick={() => setViewMode('compact')}
              aria-label="Compact view"
            >
              Compact
            </button>
          </div>
        </div>

        {/* Category filters: toggles over one list, so aria-pressed, not tabs. */}
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Template categories">
          {CATEGORY_TABS.map((tab) => {
            const isActive = selectedCategory === tab.id;
            const count = tab.id === 'mine' ? userTemplates.length : undefined;

            return (
              <button
                key={tab.id}
                type="button"
                className={segmentClass(isActive, 'w-full')}
                aria-pressed={isActive}
                onClick={() => setSelectedCategory(tab.id)}
              >
                {tab.label}
                {count !== undefined && count > 0 && (
                  <span className="data-mono text-text-muted">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        {selectedCategory === 'mine' && (
          <div>
            <Button variant="ghost" size="xs" onClick={handleImportTemplate} title="Import a .vst template file">
              Import template
            </Button>
          </div>
        )}
      </div>

      {/* -- Template list ---------------------------------------------- */}
      <div className="recessed-well min-h-0 flex-1 overflow-y-auto p-3 scrollbar-hide">
        {sortedTemplates.length === 0 ? (
          <EmptyState
            title={selectedCategory === 'mine' ? 'No custom templates yet' : 'No templates found'}
            description={
              selectedCategory === 'mine'
                ? 'Create a template or import a .vst file.'
                : 'Try a different search or category.'
            }
          >
            {selectedCategory === 'mine' ? (
              <Button variant="primary" size="sm" onClick={openCreator}>
                Create Template
              </Button>
            ) : null}
          </EmptyState>
        ) : viewMode === 'compact' ? (
          /* Compact list view */
          <div className="flex flex-col gap-2">
            {sortedTemplates.map((template, index) => (
              <motion.div
                key={template.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.02 }}
                className="raised-control vx-model-card group flex cursor-pointer items-center gap-3 rounded-md px-3 py-2"
                onClick={() => setPreviewTemplate(template)}
                role="article"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPreviewTemplate(template);
                  }
                }}
              >
                <div className="min-w-0 flex-1">
                  <h2 className="type-section truncate" title={template.name}>
                    {template.name}
                  </h2>
                  <p className="mt-1 truncate data-mono text-text-muted">
                    {template.settings.width}x{template.settings.height}, {template.settings.steps} steps
                  </p>
                </div>
                <div className="flex flex-shrink-0 items-center gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <TemplateActions
                    template={template}
                    onExport={handleExportTemplate}
                    onDelete={(id) => setDeleteTargetId(id)}
                  />
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUseTemplate(template);
                    }}
                  >
                    Use
                  </Button>
                </div>
              </motion.div>
            ))}
          </div>
        ) : (
          /* Card list - container-responsive columns (dock panes are narrow
             regardless of viewport width, so viewport breakpoints are wrong here) */
          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}
          >
            {sortedTemplates.map((template, index) => (
              <motion.div
                key={template.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
                className="raised-control vx-model-card group relative flex cursor-pointer flex-col gap-2 rounded-sm p-3"
                onClick={() => setPreviewTemplate(template)}
                role="article"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPreviewTemplate(template);
                  }
                }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="type-section min-w-0 truncate" title={template.name}>
                    {template.name}
                  </h2>
                  <MonoLabel tone="muted" className="flex-shrink-0">
                    {categoryLabels[template.category] || template.category}
                  </MonoLabel>
                </div>
                <p className="type-caption line-clamp-2">{template.description}</p>

                {/* Spec strip */}
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border pt-2">
                  <SpecCell label="Dims" value={formatDimensions(template.settings.width, template.settings.height)} />
                  <SpecCell label="Model" value={template.settings.model} />
                  <SpecCell label="Steps" value={String(template.settings.steps)} />
                </div>

                {/* Actions: shown on hover and whenever focus is inside the card */}
                <div className="flex items-center gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <TemplateActions
                    template={template}
                    onExport={handleExportTemplate}
                    onDelete={(id) => setDeleteTargetId(id)}
                  />
                  <div className="flex-1" />
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUseTemplate(template);
                    }}
                  >
                    Use Template
                  </Button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {previewTemplate && (
          <TemplatePreviewModal
            template={previewTemplate}
            onClose={() => setPreviewTemplate(null)}
            onUseTemplate={(t) => {
              setPreviewTemplate(null);
              handleUseTemplate(t);
            }}
            onEditTemplate={(t) => {
              setPreviewTemplate(null);
              setEditingTemplate(t);
              setShowCreator(true);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showCreator && (
          <TemplateCreator
            onClose={() => {
              setShowCreator(false);
              setEditingTemplate(null);
            }}
            editingTemplate={editingTemplate}
          />
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={deleteTargetId !== null}
        title="Delete Template"
        message="Delete this custom template? This cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => deleteTargetId && handleDeleteTemplate(deleteTargetId)}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
}

/** One spec cell: mono label, then the value as data. */
function SpecCell({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-1.5">
      <MonoLabel tone="muted">{label}</MonoLabel>
      <span className="data-mono truncate text-text-body" title={value}>
        {value}
      </span>
    </span>
  );
}

/** Export and Delete, offered only on custom templates. */
function TemplateActions({
  template,
  onExport,
  onDelete,
}: {
  template: ProjectTemplate;
  onExport: (template: ProjectTemplate) => void;
  onDelete: (id: string) => void;
}) {
  if (!template.isCustom) return null;
  return (
    <>
      <Button
        variant="ghost"
        size="xs"
        title="Export"
        aria-label={`Export ${template.name}`}
        onClick={(e) => {
          e.stopPropagation();
          onExport(template);
        }}
      >
        Export
      </Button>
      <Button
        variant="ghost"
        size="xs"
        title="Delete"
        aria-label={`Delete ${template.name}`}
        className="hover:text-status-error"
        onClick={(e) => {
          e.stopPropagation();
          onDelete(template.id);
        }}
      >
        Delete
      </Button>
    </>
  );
}
