import { useMemo, useState } from 'react';

import { cn } from '@/utils/cn';
import { ImageWithFallback } from '@/components/ui/ImageWithFallback';

export type MediaPreviewKind = 'image' | 'video' | 'audio';

export function isLikelyVideoPath(path: string | null | undefined) {
  if (!path) {
    return false;
  }

  const normalizedPath = path.replace(/\\/g, '/').split('?')[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v|avi|mkv|gif)$/i.test(normalizedPath);
}

export function resolveMediaSourceUrl(path: string | null | undefined) {
  if (!path) {
    return null;
  }

  const normalizedPath = path.replace(/\\/g, '/');

  if (/^(https?:)?\/\//.test(normalizedPath)) {
    return normalizedPath;
  }

  if (normalizedPath.startsWith('/outputs/')) {
    return `http://localhost:8000${normalizedPath}`;
  }

  if (/^[A-Za-z]:\//.test(normalizedPath)) {
    const encodedPath = encodeURI(normalizedPath).replace(/#/g, '%23').replace(/\?/g, '%3F');
    return `file:///${encodedPath}`;
  }

  if (normalizedPath.startsWith('/')) {
    return `file://${encodeURI(normalizedPath).replace(/#/g, '%23').replace(/\?/g, '%3F')}`;
  }

  return normalizedPath;
}

interface MediaPreviewProps {
  kind: MediaPreviewKind;
  src: string | null | undefined;
  alt: string;
  poster?: string | null;
  className?: string;
  mediaClassName?: string;
  fallbackClassName?: string;
  showControls?: boolean;
  muted?: boolean;
  loop?: boolean;
  autoPlay?: boolean;
  showPlayBadge?: boolean;
  /**
   * Grid and filmstrip tiles: draw a video as its poster only, never a
   * <video> element. Every mounted <video preload="metadata"> opens the file
   * and decodes its header, which for a gallery of clips is dozens of media
   * pipelines for thumbnails. A video without a poster shows a placeholder.
   */
  posterOnly?: boolean;
  testId?: string;
}

export function MediaPreview({
  kind,
  src,
  alt,
  poster = null,
  className,
  mediaClassName,
  fallbackClassName,
  showControls = false,
  muted,
  loop = false,
  autoPlay = false,
  showPlayBadge = false,
  posterOnly = false,
  testId,
}: MediaPreviewProps) {
  const [videoFailed, setVideoFailed] = useState(false);
  const resolvedSrc = useMemo(() => resolveMediaSourceUrl(src), [src]);
  const resolvedPoster = useMemo(() => resolveMediaSourceUrl(poster), [poster]);

  if (kind === 'image') {
    return (
      <div data-testid={testId} className={cn('relative overflow-hidden', className)}>
        <ImageWithFallback
          src={resolvedSrc ?? undefined}
          alt={alt}
          className={cn('h-full w-full', mediaClassName)}
          fallbackClassName={fallbackClassName}
        />
      </div>
    );
  }

  if (kind === 'audio') {
    return (
      <div
        data-testid={testId}
        className={cn('relative overflow-hidden bg-void', className)}
      >
        <div
          className={cn(
            'flex h-full w-full flex-col items-center justify-center gap-2 bg-elevated text-text-muted',
            fallbackClassName,
          )}
        >
          <span className="mono-label">Audio</span>
        </div>

        <div className="mono-label pointer-events-none absolute left-2 top-2 rounded-full border border-border bg-void/75 px-2 py-0.5 text-text-body backdrop-blur-sm">
          Audio
        </div>
      </div>
    );
  }

  const showVideoElement = !posterOnly && Boolean(resolvedSrc) && !videoFailed;

  return (
    <div
      data-testid={testId}
      className={cn('relative overflow-hidden bg-void', className)}
    >
      {showVideoElement ? (
        // Generated and imported clips carry no caption files, so there is no
        // track to offer; an empty <track> would claim captions that do not exist.
        // eslint-disable-next-line jsx-a11y-x/media-has-caption -- no captions exist for generated media
        <video
          src={resolvedSrc ?? undefined}
          poster={resolvedPoster ?? undefined}
          controls={showControls}
          muted={muted ?? !showControls}
          loop={loop}
          autoPlay={autoPlay}
          playsInline
          preload="metadata"
          className={cn('h-full w-full', mediaClassName)}
          onError={() => setVideoFailed(true)}
          aria-label={alt}
        />
      ) : resolvedPoster ? (
        <img
          src={resolvedPoster}
          alt={alt}
          loading="lazy"
          decoding="async"
          className={cn('h-full w-full', mediaClassName)}
        />
      ) : posterOnly && resolvedSrc ? (
        <div
          role="img"
          aria-label={alt || undefined}
          className={cn(
            'flex h-full w-full items-center justify-center bg-elevated text-text-muted',
            fallbackClassName,
          )}
        >
          <span className="mono-label" aria-hidden="true">Video</span>
        </div>
      ) : (
        <div
          className={cn(
            'flex h-full w-full flex-col items-center justify-center gap-2 bg-elevated text-text-muted',
            fallbackClassName,
          )}
        >
          <span className="mono-label text-status-error">Video unavailable</span>
        </div>
      )}

      <div className="mono-label pointer-events-none absolute left-2 top-2 rounded-full border border-border bg-void/75 px-2 py-0.5 text-text-body backdrop-blur-sm">
        Video
      </div>

      {showPlayBadge && !showControls ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="mono-label flex h-8 items-center justify-center rounded-md border border-border bg-void/70 px-3 text-text-primary shadow-overlay backdrop-blur-sm">
            Play
          </div>
        </div>
      ) : null}
    </div>
  );
}
