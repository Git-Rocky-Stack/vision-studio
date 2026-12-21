import { useState, useCallback } from 'react';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { CharacterRefCard } from '@/components/storyboard/CharacterRefCard';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { CharacterRef, LockedFeature } from '@/types/project';

interface CharacterLibraryProps {
  projectId: string;
}

export function CharacterLibrary({ projectId }: CharacterLibraryProps) {
  const {
    projects,
    addCharacter,
    deleteCharacter,
    updateCharacter,
    activeSceneId,
    assignCharacterToScene,
    removeCharacterFromScene,
  } = useAppStore(
    useShallow((s) => ({
      projects: s.projects,
      addCharacter: s.addCharacter,
      deleteCharacter: s.deleteCharacter,
      updateCharacter: s.updateCharacter,
      activeSceneId: s.activeSceneId,
      assignCharacterToScene: s.assignCharacterToScene,
      removeCharacterFromScene: s.removeCharacterFromScene,
    }))
  );

  const [deleteTarget, setDeleteTarget] = useState<CharacterRef | null>(null);
  const project = projects.find((p) => p.id === projectId);

  // Count how many scenes reference each character
  const getSceneCount = useCallback(
    (charId: string) =>
      project?.scenes.filter((s) => s.characterRefs.includes(charId)).length ?? 0,
    [project?.scenes]
  );

  if (!project) return null;

  const characters = project.characters;
  const importedCharacterElementCount =
    project.elements?.filter((element) => element.type === 'character').length ?? 0;

  const handleToggleFeature = (charId: string, feature: LockedFeature) => {
    const char = characters.find((c) => c.id === charId);
    if (!char) return;

    const isLocked = char.lockedFeatures.includes(feature);
    const updated = isLocked
      ? char.lockedFeatures.filter((f) => f !== feature)
      : [...char.lockedFeatures, feature];

    updateCharacter(projectId, charId, { lockedFeatures: updated });
  };

  const handleDeleteCharacter = () => {
    if (!deleteTarget) return;
    deleteCharacter(projectId, deleteTarget.id);
    setDeleteTarget(null);
  };

  const activeScene = project.scenes.find((s) => s.id === activeSceneId) ?? null;

  /**
   * A character card toggles that character on the scene currently being
   * worked on - the only assignment gesture the storyboard offers. Without an
   * active scene there is nothing to assign to, so the cards stay inert and
   * say so rather than pretending to act.
   */
  const handleCharacterClick = (charId: string) => {
    if (!activeScene) return;
    if (activeScene.characterRefs.includes(charId)) {
      removeCharacterFromScene(projectId, activeScene.id, charId);
    } else {
      assignCharacterToScene(projectId, activeScene.id, charId);
    }
  };

  const handleAddCharacter = () => {
    addCharacter(projectId, {
      name: `Character ${characters.length + 1}`,
      description: '',
      faceImages: [],
      bodyImages: [],
      styleImages: [],
      lockedFeatures: [],
      consistencyStrength: 0.85,
      color: '#e63946',
    });
  };

  return (
    <div className="flex flex-col border-t border-border">
      {/* Header */}
      <div className="px-4 py-2 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="type-section">Characters</h3>
          {characters.length > 0 && (
            <span className="mono-label text-text-muted">{characters.length}</span>
          )}
        </div>
        <Button
          variant="ghost"
          size="xs"
          onClick={handleAddCharacter}
          aria-label="Add character"
          title="Add character"
        >
          Add
        </Button>
      </div>

      {characters.length > 0 && !activeScene ? (
        <div className="px-4 pb-2">
          <p className="type-caption">Select a scene to assign characters to it.</p>
        </div>
      ) : null}

      {importedCharacterElementCount > 0 ? (
        <div className="px-4 pb-2">
          <p className="type-caption">
            Imported characters are in Elements above. Characters here drive consistency passes.
          </p>
        </div>
      ) : null}

      {/* Character list */}
      <div className="px-3 pb-3 space-y-1.5 max-h-[240px] overflow-y-auto">
        {characters.length === 0 ? (
          <p className="px-1 py-2 type-caption">
            No characters yet. Add one to keep it consistent across scenes.
          </p>
        ) : (
          characters.map((char) => (
            <CharacterRefCard
              key={char.id}
              character={char}
              isSelected={activeScene?.characterRefs.includes(char.id) ?? false}
              sceneCount={getSceneCount(char.id)}
              onClick={() => handleCharacterClick(char.id)}
              onDelete={() => setDeleteTarget(char)}
              onToggleFeature={(feature) => handleToggleFeature(char.id, feature)}
            />
          ))
        )}
      </div>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteCharacter}
        title="Delete Character"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This will remove it from all scenes.`
            : ''
        }
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
