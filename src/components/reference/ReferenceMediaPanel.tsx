import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { Button } from '@/components/ui/Button';
import { ImageWithFallback } from '@/components/ui/ImageWithFallback';
import { createMediaAssetFromAssetRecord, resolveAssetThumbnail } from '@/features/assets/assetRecords';
import { useAppStore } from '@/store/appStore';
import type { AssetRecord } from '@/types/assets';
import type {
  ReferenceSet,
  ReferenceSlotType,
} from '@/types/media';
import type { Element } from '@/types/project';
import { cn } from '@/utils/cn';

const REFERENCE_SLOT_OPTIONS: { id: ReferenceSlotType; label: string; description: string }[] = [
  { id: 'style', label: 'Style', description: 'Palette, lighting, and finish.' },
  { id: 'composition', label: 'Composition', description: 'Framing and layout.' },
  { id: 'character', label: 'Character', description: 'Identity and continuity.' },
  { id: 'pose', label: 'Pose', description: 'Body language and staging.' },
  { id: 'motion', label: 'Motion', description: 'Movement and timing anchors.' },
];

interface ReferenceMediaPanelProps {
  title: string;
  description: string;
  scope: ReferenceSet['scope'];
  projectId?: string | null;
  sceneId?: string | null;
  clipId?: string | null;
  preferredSlots?: ReferenceSlotType[];
  emptyState?: string;
  testId?: string;
  className?: string;
}

interface ReferenceCandidate {
  id: string;
  label: string;
  previewUrl: string;
  path: string;
  mediaAssetId: string | null;
  source: 'media' | 'asset';
  assetRecord: AssetRecord | null;
}

interface ResolvedReferenceItem {
  id: string;
  slot: ReferenceSlotType;
  label: string;
  previewUrl: string;
  path: string;
}

function elementTypeLabel(type: Element['type']) {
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

function findScopedReferenceSet(
  referenceSets: ReferenceSet[],
  scope: ReferenceSet['scope'],
  projectId?: string | null,
  sceneId?: string | null,
  clipId?: string | null,
) {
  return (
    referenceSets.find(
      (referenceSet) =>
        referenceSet.scope === scope &&
        referenceSet.projectId === (projectId ?? null) &&
        referenceSet.sceneId === (sceneId ?? null) &&
        referenceSet.clipId === (clipId ?? null),
    ) ?? null
  );
}

export function ReferenceMediaPanel({
  title,
  description,
  scope,
  projectId = null,
  sceneId = null,
  clipId = null,
  preferredSlots,
  emptyState = 'No references attached yet. Promote a reference-ready image from Assets or generated output.',
  testId = 'reference-media-panel',
  className,
}: ReferenceMediaPanelProps) {
  const {
    projects,
    assetLibrary,
    mediaAssets,
    referenceSets,
    createReferenceSet,
    updateReferenceSet,
    deleteReferenceSet,
    setElementReferenceSetLink,
    upsertMediaAsset,
  } = useAppStore(useShallow((state) => ({
    projects: state.projects,
    assetLibrary: state.assetLibrary,
    mediaAssets: state.mediaAssets,
    referenceSets: state.referenceSets,
    createReferenceSet: state.createReferenceSet,
    updateReferenceSet: state.updateReferenceSet,
    deleteReferenceSet: state.deleteReferenceSet,
    setElementReferenceSetLink: state.setElementReferenceSetLink,
    upsertMediaAsset: state.upsertMediaAsset,
  })));

  const slotOptions = useMemo(
    () =>
      preferredSlots?.length
        ? REFERENCE_SLOT_OPTIONS.filter((option) => preferredSlots.includes(option.id))
        : REFERENCE_SLOT_OPTIONS,
    [preferredSlots],
  );

  const [selectedSlot, setSelectedSlot] = useState<ReferenceSlotType>(slotOptions[0]?.id ?? 'style');
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [selectedElementId, setSelectedElementId] = useState('');

  const project = useMemo(
    () => projects.find((item) => item.id === projectId) ?? null,
    [projectId, projects],
  );
  // Memoised so the derived element lists below keep a stable input.
  const projectElements = useMemo(() => project?.elements ?? [], [project]);

  const referenceSet = useMemo(
    () => findScopedReferenceSet(referenceSets, scope, projectId, sceneId, clipId),
    [clipId, projectId, referenceSets, sceneId, scope],
  );

  const candidates = useMemo<ReferenceCandidate[]>(() => {
    const candidatesById = new Map<string, ReferenceCandidate>();

    for (const mediaAsset of mediaAssets) {
      if (mediaAsset.type !== 'image') {
        continue;
      }

      candidatesById.set(`media:${mediaAsset.id}`, {
        id: `media:${mediaAsset.id}`,
        label: mediaAsset.name,
        previewUrl: mediaAsset.thumbnailUrl || mediaAsset.previewUrl || mediaAsset.path,
        path: mediaAsset.path,
        mediaAssetId: mediaAsset.id,
        source: 'media',
        assetRecord: null,
      });
    }

    for (const asset of assetLibrary) {
      if (asset.type !== 'image' || asset.params.reference_ready === false) {
        continue;
      }

      const matchingMediaAsset =
        mediaAssets.find(
          (mediaAsset) =>
            mediaAsset.type === 'image' &&
            (mediaAsset.legacyAssetId === asset.id || mediaAsset.path === asset.path),
        ) ?? null;

      if (matchingMediaAsset) {
        candidatesById.set(`media:${matchingMediaAsset.id}`, {
          id: `media:${matchingMediaAsset.id}`,
          label: matchingMediaAsset.name,
          previewUrl:
            matchingMediaAsset.thumbnailUrl ||
            matchingMediaAsset.previewUrl ||
            matchingMediaAsset.path,
          path: matchingMediaAsset.path,
          mediaAssetId: matchingMediaAsset.id,
          source: 'media',
          assetRecord: null,
        });
        continue;
      }

      candidatesById.set(`asset:${asset.id}`, {
        id: `asset:${asset.id}`,
        label: asset.name || 'Reference image',
        previewUrl: resolveAssetThumbnail(asset) || asset.path,
        path: asset.path,
        mediaAssetId: null,
        source: 'asset',
        assetRecord: asset,
      });
    }

    return [...candidatesById.values()].sort((left, right) => left.label.localeCompare(right.label));
  }, [assetLibrary, mediaAssets]);

  const resolvedItems = useMemo(() => {
    if (!referenceSet) {
      return [];
    }

    return referenceSet.items
      .map((item) => {
        const mediaAsset = item.mediaAssetId
          ? mediaAssets.find((asset) => asset.id === item.mediaAssetId) ?? null
          : null;
        const path = item.path ?? mediaAsset?.path ?? null;

        if (!path) {
          return null;
        }

        return {
          id: item.id,
          slot: item.slot,
          label: item.label || mediaAsset?.name || 'Reference image',
          previewUrl:
            mediaAsset?.thumbnailUrl ||
            mediaAsset?.previewUrl ||
            item.path ||
            mediaAsset?.path ||
            '',
          path,
        } satisfies ResolvedReferenceItem;
      })
      .filter((item): item is ResolvedReferenceItem => Boolean(item));
  }, [mediaAssets, referenceSet]);
  const linkedElements = useMemo(
    () =>
      referenceSet
        ? projectElements.filter((element) => element.referenceSetIds.includes(referenceSet.id))
        : [],
    [projectElements, referenceSet],
  );
  const availableElements = useMemo(
    () =>
      referenceSet
        ? projectElements.filter((element) => !element.referenceSetIds.includes(referenceSet.id))
        : projectElements,
    [projectElements, referenceSet],
  );
  const canLinkElements =
    Boolean(projectId) && (scope === 'project' || scope === 'scene') && projectElements.length > 0;

  const handleAddReference = () => {
    const candidate =
      candidates.find((item) => item.id === selectedCandidateId) ??
      candidates[0] ??
      null;

    if (!candidate) {
      return;
    }

    let mediaAssetId = candidate.mediaAssetId;
    let path = candidate.path;
    let label = candidate.label;

    if (!mediaAssetId && candidate.assetRecord) {
      const nextMediaAsset = createMediaAssetFromAssetRecord(candidate.assetRecord);
      upsertMediaAsset(nextMediaAsset);
      mediaAssetId = nextMediaAsset.id;
      path = nextMediaAsset.path;
      label = nextMediaAsset.name;
    }

    const duplicateExists = referenceSet?.items.some(
      (item) =>
        item.slot === selectedSlot &&
        ((mediaAssetId && item.mediaAssetId === mediaAssetId) || item.path === path),
    );
    if (duplicateExists) {
      return;
    }

    const nextItem = {
      id: crypto.randomUUID(),
      slot: selectedSlot,
      mediaAssetId,
      path,
      label,
      orderIndex: referenceSet?.items.length ?? 0,
    };

    if (!referenceSet) {
      createReferenceSet({
        name: title,
        scope,
        projectId,
        sceneId,
        clipId,
        items: [nextItem],
        tags: [`scope:${scope}`],
      });
      return;
    }

    updateReferenceSet(referenceSet.id, {
      items: [...referenceSet.items, nextItem],
    });
  };

  const handleRemoveReference = (itemId: string) => {
    if (!referenceSet) {
      return;
    }

    const nextItems = referenceSet.items
      .filter((item) => item.id !== itemId)
      .map((item, index) => ({
        ...item,
        orderIndex: index,
      }));

    updateReferenceSet(referenceSet.id, { items: nextItems });
  };

  const handleLinkElement = () => {
    if (!referenceSet || !projectId || !selectedElementId) {
      return;
    }

    setElementReferenceSetLink(projectId, selectedElementId, referenceSet.id, true);
    setSelectedElementId('');
  };

  const handleUnlinkElement = (elementId: string) => {
    if (!referenceSet || !projectId) {
      return;
    }

    setElementReferenceSetLink(projectId, elementId, referenceSet.id, false);
  };

  const selectedSlotDescription = slotOptions.find((option) => option.id === selectedSlot)?.description;
  const fieldClass =
    'w-full rounded-md border border-border bg-elevated px-2 py-1.5 text-sm text-text-primary transition-colors hover:border-border-hover focus:border-accent-primary-border';

  // Flat by design: the host (a Generate section or the storyboard dock) is
  // already the panel, so this section is separated from its siblings by a
  // hairline rather than drawn as a second card inside it.
  return (
    <section
      data-testid={testId}
      className={cn('border-t border-border pt-3 first:border-t-0 first:pt-0', className)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex min-w-0 items-baseline gap-2">
            <h3 className="type-section min-w-0 truncate" title={title}>
              {title}
            </h3>
            <span className="data-mono shrink-0 text-text-muted">
              {resolvedItems.length} ref{resolvedItems.length === 1 ? '' : 's'}
            </span>
          </div>
          <p className="mt-1 type-caption">{description}</p>
        </div>

        {referenceSet ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => deleteReferenceSet(referenceSet.id)}
            className="shrink-0"
          >
            Clear
          </Button>
        ) : null}
      </div>

      <div className="mt-3 space-y-3">
        {resolvedItems.length > 0 ? (
          <ul className="recessed-well divide-y divide-border">
            {resolvedItems.map((item) => (
              <li key={item.id} className="flex items-center gap-3 p-2">
                <ImageWithFallback
                  src={item.previewUrl}
                  alt={item.label}
                  className="h-full w-full object-cover"
                  fallbackClassName="h-12 w-12 shrink-0 overflow-hidden rounded-sm border border-border bg-void"
                />
                <div className="min-w-0 flex-1">
                  <p className="mono-label text-text-muted">{item.slot}</p>
                  <p className="mt-1 truncate text-text-primary" title={item.label}>
                    {item.label}
                  </p>
                  <p className="truncate data-mono text-text-muted" title={item.path}>
                    {item.path}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => handleRemoveReference(item.id)}
                  aria-label={`Remove ${item.label}`}
                  className="shrink-0"
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="type-caption">{emptyState}</p>
        )}

        <div className="space-y-2">
          <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
            <label className="space-y-1">
              <span className="mono-label block text-text-muted">Slot</span>
              <select
                data-testid={`${testId}-slot-select`}
                value={selectedSlot}
                onChange={(event) => setSelectedSlot(event.target.value as ReferenceSlotType)}
                className={fieldClass}
              >
                {slotOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="min-w-0 space-y-1">
              <span className="mono-label block text-text-muted">Image</span>
              <select
                data-testid={`${testId}-media-select`}
                value={selectedCandidateId}
                onChange={(event) => setSelectedCandidateId(event.target.value)}
                className={fieldClass}
              >
                <option value="">
                  {candidates.length > 0 ? 'Choose an image' : 'No reference-ready images available'}
                </option>
                {candidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.label} {candidate.source === 'asset' ? '(promote)' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 type-caption">
              <span className="data-mono">{candidates.length}</span> reference-ready image
              {candidates.length === 1 ? '' : 's'}. {selectedSlotDescription}
            </p>
            <Button
              type="button"
              size="xs"
              variant="secondary"
              disabled={candidates.length === 0}
              data-testid={`${testId}-add-button`}
              onClick={handleAddReference}
              className="shrink-0"
            >
              Add
            </Button>
          </div>
        </div>

        {canLinkElements ? (
          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="mono-label text-text-muted">Linked Elements</p>
              <span className="data-mono text-text-muted">{linkedElements.length} linked</span>
            </div>
            <p className="type-caption">
              Connect this reference set to the Elements that should reuse it.
            </p>

            {referenceSet && linkedElements.length > 0 ? (
              <ul className="space-y-1">
                {linkedElements.map((element) => (
                  <li
                    key={`${referenceSet.id}-${element.id}`}
                    className="flex items-center gap-2"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: element.color }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 truncate text-text-primary" title={element.name}>
                      {element.name}
                    </span>
                    <span className="mono-label shrink-0 text-text-muted">
                      {elementTypeLabel(element.type)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      aria-label={`Unlink ${element.name}`}
                      onClick={() => handleUnlinkElement(element.id)}
                      className="ml-auto shrink-0"
                    >
                      Unlink
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="type-caption">
                {referenceSet
                  ? 'No Elements linked yet.'
                  : 'Add a reference to this set before linking it to Elements.'}
              </p>
            )}

            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <label className="min-w-0 space-y-1">
                <span className="mono-label block text-text-muted">Attach to Element</span>
                <select
                  data-testid={`${testId}-element-select`}
                  value={selectedElementId}
                  onChange={(event) => setSelectedElementId(event.target.value)}
                  className={fieldClass}
                >
                  <option value="">
                    {availableElements.length > 0
                      ? 'Choose an Element'
                      : 'All Elements already linked'}
                  </option>
                  {availableElements.map((element) => (
                    <option key={element.id} value={element.id}>
                      {element.name} ({elementTypeLabel(element.type)})
                    </option>
                  ))}
                </select>
              </label>

              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!referenceSet || !selectedElementId}
                data-testid={`${testId}-link-element-button`}
                onClick={handleLinkElement}
              >
                Link Element
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
