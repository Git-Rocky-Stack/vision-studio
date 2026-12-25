import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/appStore';
import { PerformancePanel } from './PerformancePanel';

describe('PerformancePanel', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });
  afterEach(() => cleanup());

  it('renders a tri-state control for each optimization', () => {
    render(<PerformancePanel />);
    for (const label of ['Compile', 'Quantization', 'SDPA', 'Channels Last', 'Attention Slicing', 'TensorRT']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('writes a tri-state change to the store', () => {
    render(<PerformancePanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Compile off' }));
    expect(useAppStore.getState().accelerationSettings.compile).toBe('off');
  });

  it('shows the applied/skipped/fell-back readout', () => {
    useAppStore.getState().setLastAppliedAcceleration({
      applied: ['sdpa', 'compile:reduce-overhead'],
      skipped: ['quantization:int8 (backend unavailable)'],
      fellBack: ['compile (RuntimeError, ran eager)'],
    });
    render(<PerformancePanel />);
    expect(screen.getByText('sdpa')).toBeInTheDocument();
    expect(screen.getByText('quantization:int8 (backend unavailable)')).toBeInTheDocument();
    expect(screen.getByText('compile (RuntimeError, ran eager)')).toBeInTheDocument();
  });

  it('uses no banned decorative glyphs', () => {
    const { container } = render(<PerformancePanel />);
    // Build the banned-glyph set from numeric code points so this source line
    // does not itself trip the ui-glyphs guard (mirrors src/styles/ui-glyphs.test.ts):
    // middot, bullet, em-dash, en-dash, minus, multiply, ellipsis.
    const bannedCodePoints = [0x00b7, 0x2022, 0x2014, 0x2013, 0x2212, 0x00d7, 0x2026];
    const banned = new Set(bannedCodePoints);
    const hasBannedGlyph = Array.from(container.textContent ?? '').some((ch) =>
      banned.has(ch.codePointAt(0) ?? -1)
    );
    expect(hasBannedGlyph).toBe(false);
  });

  it('surfaces TensorRT state from the applied readout', () => {
    useAppStore.getState().setLastAppliedAcceleration({
      applied: ['tensorrt:cached'], skipped: [], fellBack: [],
    });
    render(<PerformancePanel />);
    expect(screen.getByText(/cached & active/i)).toBeInTheDocument();
  });

  it('surfaces a TensorRT fallback reason', () => {
    useAppStore.getState().setLastAppliedAcceleration({
      applied: [], skipped: [], fellBack: ['tensorrt (build/load failed: RuntimeError, ran eager)'],
    });
    render(<PerformancePanel />);
    expect(screen.getByText(/ran eager/i)).toBeInTheDocument();
  });

  describe('optional backend packages', () => {
    function reportAvailability(availability: Record<string, { available: boolean; reason?: string }>) {
      useAppStore.setState({
        systemInfo: { ...useAppStore.getState().systemInfo, availability },
      });
    }

    it('keeps every optimization selectable while availability is unreported', () => {
      render(<PerformancePanel />);
      for (const name of ['Quantization on', 'TensorRT on', 'Compile on']) {
        expect(screen.getByRole('button', { name })).toBeEnabled();
      }
    });

    it('ends the reason with one full stop, whether or not the backend sent one', () => {
      reportAvailability({
        quantization: { available: false, reason: 'optimum-quanto is not installed.' },
        tensorrt: { available: false, reason: 'No model family has been verified for TensorRT yet' },
      });
      render(<PerformancePanel />);

      expect(screen.getByText(/verified for TensorRT yet\. Generations run without it\./)).toBeInTheDocument();
      expect(screen.getByText(/is not installed\. Generations run without it\./)).toBeInTheDocument();
    });

    it('disables quantization and TensorRT up front with the reason when the build lacks them', () => {
      reportAvailability({
        quantization: { available: false, reason: 'optimum-quanto is not installed.' },
        tensorrt: { available: false },
      });
      render(<PerformancePanel />);

      for (const value of ['auto', 'on', 'off']) {
        expect(screen.getByRole('button', { name: `Quantization ${value}` })).toBeDisabled();
        expect(screen.getByRole('button', { name: `TensorRT ${value}` })).toBeDisabled();
      }
      expect(screen.getByRole('button', { name: 'Quantization on' })).toHaveAccessibleDescription(
        /optimum-quanto is not installed/,
      );
      expect(screen.getByRole('button', { name: 'TensorRT on' })).toHaveAccessibleDescription(
        /Not included in this build/,
      );
      // Unrelated optimizations stay usable.
      expect(screen.getByRole('button', { name: 'Compile on' })).toBeEnabled();
    });

    it('leaves a reported-available feature enabled', () => {
      reportAvailability({ tensorrt: { available: true } });
      render(<PerformancePanel />);
      expect(screen.getByRole('button', { name: 'TensorRT on' })).toBeEnabled();
    });

    it('marks the selected tri-state as pressed', () => {
      render(<PerformancePanel />);
      expect(screen.getByRole('button', { name: 'Compile auto' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'Compile off' })).toHaveAttribute('aria-pressed', 'false');
    });
  });
});
