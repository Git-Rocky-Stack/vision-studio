import { memo, useId, useRef, useState, useCallback } from 'react';
import { readFileAsDataUrl } from '@/utils/readFileAsDataUrl';
import { cn } from '@/utils/cn';
import {
  START_FRAME_MAX_BYTES,
  START_FRAME_MAX_MEGABYTES,
  START_FRAME_MIME_TYPES,
} from '../../../shared/startFrame';

/** Why the video backend would refuse this file, or null when it can use it. */
function refusalFor(file: File): string | null {
  if (!START_FRAME_MIME_TYPES.some((type) => type === file.type)) {
    return 'Use a PNG, JPEG or WebP image.';
  }
  return file.size > START_FRAME_MAX_BYTES
    ? `This image is over ${START_FRAME_MAX_MEGABYTES} MB. Use a smaller one.`
    : null;
}

interface CompactImageDropZoneProps {
  label: string;
  image: string | null;
  onImageChange: (image: string | null) => void;
}

export const CompactImageDropZone = memo(function CompactImageDropZone({
  label,
  image,
  onImageChange,
}: CompactImageDropZoneProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();

  const handleFile = useCallback(
    (file: File) => {
      const refusal = refusalFor(file);
      setError(refusal);
      if (refusal) return;
      readFileAsDataUrl(file).then((dataUrl) => {
        onImageChange(dataUrl);
      }).catch((err) => {
        console.error('Failed to read file:', err);
        setError('This image could not be read.');
      });
    },
    [onImageChange]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
      // Choosing the same file again must fire another change event.
      e.target.value = '';
    },
    [handleFile]
  );

  const handleRemove = useCallback(() => {
    onImageChange(null);
  }, [onImageChange]);

  return (
    <div>
      {/* Names the file input, which stays mounted while an image is set. */}
      <label htmlFor={fileInputId} className="mono-label text-text-body mb-1.5 block">{label}</label>

      {image ? (
        <div className="relative w-full aspect-video rounded-md overflow-hidden border border-border bg-void">
          <img src={image} alt={label} className="w-full h-full object-contain" />
          <button
            type="button"
            onClick={handleRemove}
            aria-label={`Remove ${label}`}
            className="mono-label absolute top-1.5 right-1.5 h-7 rounded-md bg-void/80 px-2 text-text-primary transition hover:bg-status-error"
          >
            Remove
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(true); }}
          onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(false); }}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-label={`Upload ${label}`}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={cn(
            'flex items-center justify-center rounded-md border border-dashed px-3 py-4 cursor-pointer transition',
            isDragOver
              ? 'border-accent-primary bg-accent-primary-muted/20'
              : 'border-border hover:border-border-hover hover:bg-elevated/30'
          )}
        >
          <span className="type-caption">Drop image or click</span>
        </div>
      )}
      <input
        ref={fileInputRef}
        id={fileInputId}
        type="file"
        accept=".png,.jpg,.jpeg,.webp"
        onChange={handleFileInput}
        className="hidden"
      />
      {error && (
        <p role="alert" className="mt-1.5 type-caption text-status-error">{error}</p>
      )}
    </div>
  );
});
