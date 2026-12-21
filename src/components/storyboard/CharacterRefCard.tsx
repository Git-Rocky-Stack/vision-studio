import { memo, useState } from 'react';
import { cn } from '@/utils/cn';
import { motion } from 'framer-motion';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import type { CharacterRef, LockedFeature } from '@/types/project';

interface CharacterRefCardProps {
  character: CharacterRef;
  isSelected: boolean;
  sceneCount: number; // number of scenes referencing this character
  onClick: () => void;
  onDelete?: () => void;
  onToggleFeature?: (feature: LockedFeature) => void;
}

const FEATURE_LABELS: Record<LockedFeature, string> = {
  face: 'Face',
  body: 'Body',
  style: 'Style',
  pose: 'Pose',
};

export const CharacterRefCard = memo(function CharacterRefCard({
  character,
  isSelected,
  sceneCount,
  onClick,
  onDelete,
  onToggleFeature,
}: CharacterRefCardProps) {
  const [isHovered, setIsHovered] = useState(false);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <motion.div
      data-testid="character-ref-card"
      aria-label={`${character.name}, ${sceneCount} scene${sceneCount !== 1 ? 's' : ''}`}
      // A toggle button: selection is aria-pressed, as on SceneCard.
      aria-pressed={isSelected}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
      tabIndex={0}
      role="button"
      layout
      initial={false}
      animate={{ scale: isSelected ? 1.01 : 1 }}
      transition={{ duration: 0.15 }}
      className={cn(
        'group flex items-center gap-3 p-2.5 rounded-md border cursor-pointer select-none',
        'transition duration-200',
        'bg-elevated border-border hover:border-accent-primary/40',
        isSelected && 'ring-2 ring-accent-primary bg-accent-primary-muted/10 border-accent-primary/60'
      )}
    >
      {/* Color indicator */}
      <div
        className="w-1 h-10 rounded-full flex-shrink-0"
        style={{ backgroundColor: character.color }}
        aria-hidden="true"
      />

      {/* Avatar: the first face image, or an empty slot until there is one. */}
      <div className="relative w-8 h-8 rounded-full overflow-hidden flex-shrink-0 bg-void border border-border">
        {character.faceImages.length > 0 ? (
          <img
            src={character.faceImages[0]}
            alt={character.name}
            className="w-full h-full object-cover"
          />
        ) : null}

        {/* Multi-image badge */}
        {character.faceImages.length > 1 && (
          <span className="mono-label absolute -bottom-0.5 -right-0.5 px-1 rounded-full bg-accent-primary text-void leading-none">
            {character.faceImages.length}
          </span>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-1">
          <h4 className="type-section truncate leading-tight" title={character.name}>
            {character.name}
          </h4>

          {/* Delete button */}
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              aria-label={`Delete ${character.name}`}
              className={cn(
                'mono-label flex-shrink-0 rounded-md px-1.5 py-1 transition duration-150',
                'text-text-muted hover:text-status-error hover:bg-status-error-muted',
                'opacity-0 pointer-events-none focus-visible:opacity-100 focus-visible:pointer-events-auto',
                (isHovered || isSelected) && 'opacity-100 pointer-events-auto'
              )}
            >
              Delete
            </button>
          )}
        </div>

        {/* Feature locks: a toggle per feature; the selected cap means locked. */}
        <div className={cn(SEGMENT_GROUP_CLASS, 'mt-1')}>
          {(Object.keys(FEATURE_LABELS) as LockedFeature[]).map((feature) => {
            const isLocked = character.lockedFeatures.includes(feature);
            return (
              <button
                key={feature}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFeature?.(feature);
                }}
                type="button"
                aria-label={`${FEATURE_LABELS[feature]} ${isLocked ? 'locked' : 'unlocked'}`}
                aria-pressed={isLocked}
                title={`${isLocked ? 'Unlock' : 'Lock'} ${FEATURE_LABELS[feature].toLowerCase()}`}
                className={segmentClass(isLocked, 'px-1.5')}
              >
                {FEATURE_LABELS[feature]}
              </button>
            );
          })}
        </div>

        {/* Scene count */}
        {sceneCount > 0 && (
          <p className="mono-label mt-1 text-text-muted">
            {sceneCount} scene{sceneCount !== 1 ? 's' : ''}
          </p>
        )}
      </div>
    </motion.div>
  );
});
