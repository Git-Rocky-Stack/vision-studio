import type { ReactNode } from 'react';
import { Led } from '@/components/hardware';

interface RouteStatusCardProps {
  /** The route's name, e.g. "OpenRouter Still Image Route". */
  title: string;
  /**
   * Whether the route can actually run: a hosted model is chosen and the
   * account holds a key. Drives the LED - play when ready, cue when the route
   * is selected but not configured - so the indicator reports real state.
   */
  ready: boolean;
  /** Spoken in place of the LED, which is decorative to assistive tech. */
  readyLabel?: string;
  notReadyLabel?: string;
  children?: ReactNode;
}

/**
 * The hosted-route summary shown where a panel would otherwise offer its
 * local model picker (Generate, Quick Generate, Batch). One recipe: a
 * recessed well holding a status LED, the route name and its details. Words
 * only: the raised icon cap that used to lead it said nothing the name did not.
 */
export function RouteStatusCard({
  title,
  ready,
  readyLabel = 'Ready',
  notReadyLabel = 'Not configured',
  children,
}: RouteStatusCardProps) {
  return (
    <div className="recessed-well px-3 py-3" data-route-ready={ready ? 'true' : 'false'}>
      <div className="flex items-center gap-2">
        <Led color={ready ? 'play' : 'cue'} size={7} />
        <p className="min-w-0 truncate type-section" title={title}>{title}</p>
        <span className="sr-only">{ready ? readyLabel : notReadyLabel}</span>
      </div>
      {children}
    </div>
  );
}
