import { useEffect, useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { pipelineUnsupportedReason, startPipelineRun } from '@/features/pipeline/runPipelineExecution';
import { pushNotice, reportActionError } from '@/features/notices';

interface MenuItem {
  id: string;
  label: string;
  action: () => void;
  disabled?: boolean;
  /** Why the item is disabled, shown as its tooltip. */
  reason?: string;
}

interface MenuSection {
  /** A non-interactive label over the section's items. */
  heading?: string;
  items: MenuItem[];
}

interface CanvasContextMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  /** Open the generation metadata for the current image; omitted when there is none. */
  onShowGenerationInfo?: () => void;
  onZoomToFit?: () => void;
  onZoom100?: () => void;
}

export function CanvasContextMenu({
  x,
  y,
  onClose,
  onShowGenerationInfo,
  onZoomToFit,
  onZoom100,
}: CanvasContextMenuProps) {
  const { currentImage, currentImageAssetPath, setActiveTab, pipelines } = useAppStore(
    useShallow((s) => ({
      currentImage: s.currentImage,
      currentImageAssetPath: s.currentImageAssetPath,
      setActiveTab: s.setActiveTab,
      pipelines: s.pipelines,
    }))
  );
  const menuRef = useRef<HTMLDivElement>(null);
  // A failed action keeps the menu open with the reason, instead of closing
  // as if it had worked.
  const [actionError, setActionError] = useState<string | null>(null);

  // Close on outside click or Escape
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // The menu owns this Escape; workspace shortcuts behind it must not see it.
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);

    requestAnimationFrame(() => {
      const firstItem = menuRef.current?.querySelector<HTMLElement>('button:not([disabled])');
      firstItem?.focus();
    });

    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  // Ensure menu stays within viewport
  useEffect(() => {
    if (!menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      menuRef.current.style.left = `${x - rect.width}px`;
    }
    if (rect.bottom > window.innerHeight) {
      menuRef.current.style.top = `${y - rect.height}px`;
    }
  }, [x, y]);

  const handleCopyImage = async () => {
    if (!currentImage) return;
    try {
      const response = await fetch(currentImage);
      if (!response.ok) throw new Error(`the image could not be read (${response.status})`);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type]: blob }),
      ]);
    } catch (err) {
      setActionError(`Copy failed: ${err instanceof Error ? err.message : 'clipboard unavailable'}`);
      return;
    }
    onClose();
  };

  const handleSaveAs = async () => {
    if (!currentImageAssetPath) return;
    try {
      const destinationPath = await window.electron.dialog.saveFile({
        defaultPath: currentImageAssetPath.split('/').pop() || `image-${Date.now()}.png`,
        filters: [
          { name: 'Images', extensions: ['png', 'jpg', 'webp'] },
        ],
      });

      if (destinationPath) {
        const result = await window.electron.assets.export(currentImageAssetPath, destinationPath);
        if (!result?.success) {
          setActionError(`Save failed: ${result?.error ?? 'the file could not be written'}`);
          return;
        }
      }
    } catch (err) {
      setActionError(`Save failed: ${err instanceof Error ? err.message : 'unknown error'}`);
      return;
    }
    onClose();
  };

  const handleSendToEdit = () => {
    if (currentImage) {
      setActiveTab('canvas');
    }
    onClose();
  };

  const handleOpenInExplorer = async () => {
    if (!currentImageAssetPath) return;
    try {
      const result = await window.electron.assets.reveal(currentImageAssetPath);
      if (result && !result.success) {
        setActionError(`Could not open the folder: ${result.error ?? 'unknown error'}`);
        return;
      }
    } catch (err) {
      setActionError(`Could not open the folder: ${err instanceof Error ? err.message : 'unknown error'}`);
      return;
    }
    onClose();
  };

  // Refine runs the pipeline for real (startPipelineRun). The menu closes
  // immediately, so the outcome is reported as a notice.
  const refineItems: MenuItem[] = pipelines.map((p) => {
    const unsupported = pipelineUnsupportedReason(p);
    return {
      id: `refine-${p.id}`,
      label: p.name,
      action: () => {
        if (currentImageAssetPath && !unsupported) {
          const sourcePath = currentImageAssetPath;
          void startPipelineRun(p.id, sourcePath)
            .then((result) => {
              if (result.status === 'error') {
                reportActionError(`${p.name} failed: ${result.error ?? 'unknown error'}`);
              } else if (result.status === 'complete') {
                const place = result.output?.canvas ? 'on the Edit canvas' : 'in Assets';
                pushNotice('success', `${p.name} finished. The result is ${place}.`);
              }
            })
            .catch((error: unknown) => {
              // The menu has already closed, so a thrown run surfaces as a notice.
              reportActionError(`${p.name} failed: ${error instanceof Error ? error.message : 'unknown error'}`);
            });
        }
        onClose();
      },
      disabled: !currentImageAssetPath || Boolean(unsupported),
      reason: unsupported ?? (!currentImageAssetPath ? 'Needs an image saved in Assets.' : undefined),
    };
  });

  const sections: MenuSection[] = [
    {
      items: [
        { id: 'copy', label: 'Copy Image', action: handleCopyImage, disabled: !currentImage },
        { id: 'save', label: 'Save As', action: handleSaveAs, disabled: !currentImageAssetPath },
        { id: 'edit', label: 'Send to Edit', action: handleSendToEdit, disabled: !currentImage },
      ],
    },
    ...(refineItems.length > 0 ? [{ heading: 'Refine', items: refineItems }] : []),
    {
      items: [
        {
          id: 'info',
          label: 'Generation Info',
          action: () => {
            onShowGenerationInfo?.();
            onClose();
          },
          disabled: !currentImage || !onShowGenerationInfo,
          reason: currentImage && !onShowGenerationInfo ? 'No generation record for this image.' : undefined,
        },
        { id: 'explorer', label: 'Open in Explorer', action: handleOpenInExplorer, disabled: !currentImageAssetPath },
      ],
    },
    {
      items: [
        {
          id: 'fit',
          label: 'Zoom to Fit',
          action: () => {
            onZoomToFit?.();
            onClose();
          },
          disabled: !onZoomToFit,
        },
        {
          id: 'zoom100',
          label: 'Zoom to 100%',
          action: () => {
            onZoom100?.();
            onClose();
          },
          disabled: !onZoom100,
        },
      ],
    },
  ];

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Canvas context menu"
      // Focus lives on the items (roving); the menu itself is focusable only
      // programmatically, as the menu pattern requires.
      tabIndex={-1}
      onKeyDown={(e) => {
        const items = menuRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])');
        if (!items || items.length === 0) return;
        const currentIdx = Array.from(items).indexOf(document.activeElement as HTMLElement);

        if (e.key === 'ArrowDown') {
          e.preventDefault();
          const next = currentIdx < items.length - 1 ? currentIdx + 1 : 0;
          items[next]?.focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          const prev = currentIdx > 0 ? currentIdx - 1 : items.length - 1;
          items[prev]?.focus();
        } else if (e.key === 'Home') {
          e.preventDefault();
          items[0]?.focus();
        } else if (e.key === 'End') {
          e.preventDefault();
          items[items.length - 1]?.focus();
        } else if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) {
          // Type-ahead: focus next item starting with typed letter
          const letter = e.key.toLowerCase();
          const startIdx = currentIdx + 1;
          const allItems = Array.from(items);
          const reordered = [...allItems.slice(startIdx), ...allItems.slice(0, startIdx)];
          const match = reordered.find((item) =>
            item.textContent?.trim().toLowerCase().startsWith(letter)
          );
          if (match) match.focus();
        }
      }}
      className="fixed z-50 min-w-[200px] py-1.5 bg-elevated border border-border rounded-overlay shadow-overlay"
      style={{ left: x, top: y }}
    >
      {actionError && (
        <p role="alert" className="mx-2 mb-1 max-w-[240px] rounded-md px-2 py-1.5 type-caption text-status-error">
          {actionError}
        </p>
      )}
      {sections.map((section, sectionIdx) => (
        <div key={sectionIdx} role="group" aria-label={section.heading}>
          {sectionIdx > 0 && (
            <div className="my-2 mx-2 h-px bg-border" role="separator" />
          )}
          {section.heading && (
            <p className="mono-label px-3 pb-1 pt-0.5 text-text-muted" aria-hidden="true">
              {section.heading}
            </p>
          )}
          {section.items.map((menuItem) => (
            <button
              key={menuItem.id}
              type="button"
              onClick={menuItem.action}
              disabled={menuItem.disabled}
              role="menuitem"
              aria-disabled={menuItem.disabled}
              title={menuItem.reason}
              className={cn(
                'mono-label flex w-full items-center px-3 py-2 text-left transition',
                menuItem.disabled
                  ? 'text-text-muted cursor-not-allowed opacity-50'
                  : 'text-text-primary hover:bg-accent-primary-muted hover:text-accent-primary'
              )}
            >
              <span className="truncate">{menuItem.label}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
