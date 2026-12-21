import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Led } from '@/components/hardware';
import { cn } from '@/utils/cn';
import type { Element, ImportDraft, ImportDraftElementCandidate, ImportDraftScene } from '@/types/project';

interface ImportDraftReviewProps {
  draft: ImportDraft;
  existingElements?: Pick<Element, 'id' | 'name' | 'type'>[];
  onChange: (draft: ImportDraft) => void;
  onApprove: (draft: ImportDraft) => void;
  onClose: () => void;
  onDiscard: () => void;
}

function elementTypeLabel(type: ImportDraftElementCandidate['type']) {
  switch (type) {
    case 'character':
      return 'Character';
    case 'location':
      return 'Location';
    case 'object':
      return 'Object';
    case 'style':
      return 'Style';
    default:
      return 'Element';
  }
}

export function ImportDraftReview({
  draft,
  existingElements = [],
  onChange,
  onApprove,
  onClose,
  onDiscard,
}: ImportDraftReviewProps) {
  const acceptedSceneCount = draft.sceneDrafts.filter((scene) => scene.accepted).length;
  const acceptedElementCount = draft.elementDrafts.filter((candidate) => candidate.accepted).length;
  const hasBlockingIssues = draft.issues.some((issue) => issue.severity === 'error');
  const canApprove = !hasBlockingIssues && acceptedSceneCount > 0;
  const existingElementMap = new Map(existingElements.map((element) => [element.id, element]));

  const updateScene = (sceneId: string, updates: Partial<ImportDraftScene>) => {
    onChange({
      ...draft,
      sceneDrafts: draft.sceneDrafts.map((sceneDraft) =>
        sceneDraft.id === sceneId
          ? {
              ...sceneDraft,
              ...updates,
              shotBeats: updates.shotBeats ?? sceneDraft.shotBeats,
              elementCandidateIds: updates.elementCandidateIds ?? sceneDraft.elementCandidateIds,
            }
          : sceneDraft,
      ),
    });
  };

  const updateElement = (
    elementId: string,
    updates: Partial<ImportDraftElementCandidate>,
  ) => {
    onChange({
      ...draft,
      elementDrafts: draft.elementDrafts.map((candidate) =>
        candidate.id === elementId ? { ...candidate, ...updates } : candidate,
      ),
    });
  };

  const removeElementLinkFromScene = (sceneId: string, elementId: string) => {
    const sceneDraft = draft.sceneDrafts.find((scene) => scene.id === sceneId);
    if (!sceneDraft) {
      return;
    }

    updateScene(sceneId, {
      elementCandidateIds: sceneDraft.elementCandidateIds.filter((candidateId) => candidateId !== elementId),
      shotBeats: sceneDraft.shotBeats.map((shotBeat) => ({
        ...shotBeat,
        elementIds: shotBeat.elementIds.filter((candidateId) => candidateId !== elementId),
        metadata: { ...shotBeat.metadata },
      })),
    });
  };

  return (
    // The review renders in the 320px story dock, so it is one column at every
    // window size: the old xl two-column grid pushed the element column out of
    // the dock. Scenes and elements are hairline-split lists, not boxed cards.
    <section
      className="border-b border-border bg-panel/60"
      data-testid="import-draft-review"
      aria-labelledby="import-draft-review-title"
    >
      <div className="flex items-start justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <Led color={draft.status === 'approved' ? 'play' : 'cue'} />
            <h3 id="import-draft-review-title" className="min-w-0 truncate type-section" title={draft.title || 'Import Draft'}>
              {draft.title || 'Import Draft'}
            </h3>
            <span className="flex-shrink-0 mono-label text-text-muted">
              {draft.status === 'approved' ? 'Approved' : 'Reviewing'}
            </span>
          </div>
          <p className="mt-1 type-caption">
            Check the scenes and elements before the storyboard changes.
          </p>
        </div>
        <Button variant="ghost" size="xs" aria-label="Close review" onClick={onClose}>
          Close
        </Button>
      </div>

      <dl className="grid grid-cols-3 divide-x divide-border border-t border-border">
        <SummaryCard label="Scenes" value={acceptedSceneCount} detail={`${draft.sceneDrafts.length} detected`} />
        <SummaryCard label="Elements" value={acceptedElementCount} detail={`${draft.elementDrafts.length} found`} />
        <SummaryCard label="Issues" value={draft.issues.length} detail={hasBlockingIssues ? 'Blocking' : 'None blocking'} />
      </dl>

      {draft.issues.length > 0 ? (
        <ul className="divide-y divide-border border-t border-border px-4">
          {draft.issues.map((issue) => (
            <li key={issue.id} className="flex items-start gap-3 py-3">
              <Led color={ISSUE_LED[issue.severity]} className="mt-1.5" />
              <div className="min-w-0">
                <p className="data-mono text-text-primary">{issue.code}</p>
                <p className="mt-1 text-text-body">{issue.message}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="border-t border-border px-4 py-3">
        <h4 className="type-section">Scenes</h4>
        <ul className="mt-1 divide-y divide-border">
          {draft.sceneDrafts.map((sceneDraft) => {
            const linkedCandidates = sceneDraft.elementCandidateIds
              .map((candidateId) => draft.elementDrafts.find((candidate) => candidate.id === candidateId))
              .filter((candidate): candidate is ImportDraftElementCandidate => Boolean(candidate));

            return (
              <li
                key={sceneDraft.id}
                className={cn('py-3 transition-opacity', !sceneDraft.accepted && 'opacity-60')}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-3">
                    <span className="mono-label text-text-primary">Scene {sceneDraft.orderIndex + 1}</span>
                    <span className="mono-label text-text-muted">
                      {sceneDraft.shotBeats.length} beat{sceneDraft.shotBeats.length !== 1 ? 's' : ''}
                    </span>
                  </p>

                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => updateScene(sceneDraft.id, { accepted: !sceneDraft.accepted })}
                  >
                    {sceneDraft.accepted ? 'Remove' : 'Restore'}
                  </Button>
                </div>

                <div className="mt-3 grid gap-3">
                  <Input
                    label="Scene name"
                    value={sceneDraft.name}
                    onChange={(event) => updateScene(sceneDraft.id, { name: event.target.value })}
                    disabled={!sceneDraft.accepted}
                  />
                  <Input
                    label="Prompt seed"
                    value={sceneDraft.promptSeed}
                    onChange={(event) => updateScene(sceneDraft.id, { promptSeed: event.target.value })}
                    disabled={!sceneDraft.accepted}
                  />
                  <Textarea
                    label="Summary"
                    rows={3}
                    value={sceneDraft.summary}
                    onChange={(event) => updateScene(sceneDraft.id, { summary: event.target.value })}
                    disabled={!sceneDraft.accepted}
                  />
                </div>

                {linkedCandidates.length > 0 ? (
                  <div className="mt-3">
                    <p className="mono-label text-text-muted">Linked elements</p>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {linkedCandidates.map((candidate) => (
                        <li
                          key={`${sceneDraft.id}-${candidate.id}`}
                          className={cn(
                            'mono-label inline-flex max-w-full items-center gap-1.5 rounded-full border py-0.5 pl-2.5',
                            sceneDraft.accepted ? 'pr-1' : 'pr-2.5',
                            candidate.accepted
                              ? 'border-border bg-canvas text-text-body'
                              : 'border-border/60 bg-surface/40 text-text-muted',
                          )}
                        >
                          <span className="min-w-0 truncate" title={candidate.name}>{candidate.name}</span>
                          {sceneDraft.accepted ? (
                            <button
                              type="button"
                              onClick={() => removeElementLinkFromScene(sceneDraft.id, candidate.id)}
                              className="mono-label rounded-full px-1.5 py-0.5 text-text-muted transition hover:bg-elevated hover:text-text-primary"
                              aria-label={`Remove ${candidate.name} from ${sceneDraft.name}`}
                            >
                              Unlink
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="border-t border-border px-4 py-3">
        <h4 className="type-section">Elements</h4>
        {draft.elementDrafts.length === 0 ? (
          <p className="mt-2 type-caption">
            No reusable elements were detected. You can still commit the scenes and add elements later.
          </p>
        ) : (
          <ul className="mt-1 divide-y divide-border">
            {draft.elementDrafts.map((candidate) => {
              const mergeTarget = candidate.mergeTargetElementId
                ? existingElementMap.get(candidate.mergeTargetElementId) ?? null
                : null;

              return (
                <li
                  key={candidate.id}
                  className={cn('py-3 transition-opacity', !candidate.accepted && 'opacity-60')}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="mono-label rounded-full border border-border px-2 py-0.5 text-text-muted">
                      {elementTypeLabel(candidate.type)}
                    </span>

                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => updateElement(candidate.id, { accepted: !candidate.accepted })}
                    >
                      {candidate.accepted ? 'Discard' : 'Restore'}
                    </Button>
                  </div>

                  {mergeTarget ? (
                    <p className="mt-2 type-caption">
                      Suggested merge with existing {mergeTarget.type}: <span className="text-text-primary">{mergeTarget.name}</span>
                    </p>
                  ) : null}

                  <div className="mt-3">
                    <Input
                      label="Element name"
                      value={candidate.name}
                      onChange={(event) => updateElement(candidate.id, { name: event.target.value })}
                      disabled={!candidate.accepted}
                    />
                  </div>

                  {candidate.description ? (
                    <p className="mt-2 text-text-body">{candidate.description}</p>
                  ) : null}

                  {candidate.tags.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {candidate.tags.map((tag) => (
                        <li
                          key={`${candidate.id}-${tag}`}
                          className="mono-label rounded-full border border-border px-2 py-0.5 text-text-muted"
                        >
                          {tag}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer: the two ways out of the review, with the reason Commit is
          unavailable when it is. */}
      <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
        {!canApprove ? (
          <p className="type-caption">
            {hasBlockingIssues
              ? 'Resolve the blocking issues to commit this draft.'
              : 'Keep at least one scene in the draft to commit it.'}
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <Button variant="danger" size="xs" aria-label="Discard draft" onClick={onDiscard}>
            Discard
          </Button>
          <Button
            variant="primary"
            size="xs"
            onClick={() => onApprove({ ...draft, status: 'approved' })}
            disabled={!canApprove}
          >
            Commit to Storyboard
          </Button>
        </div>
      </div>
    </section>
  );
}

const ISSUE_LED: Record<'info' | 'warning' | 'error', string> = {
  info: 'jog',
  warning: 'cue',
  error: 'rec',
};

/** One readout in the summary row: a mono label, the count, and its context. */
function SummaryCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail: string;
}) {
  return (
    <div className="min-w-0 px-4 py-3">
      <dt className="mono-label text-text-muted">{label}</dt>
      <dd className="mt-1 data-mono text-text-primary">{value}</dd>
      <dd className="mt-0.5 truncate type-caption" title={detail}>{detail}</dd>
    </div>
  );
}
