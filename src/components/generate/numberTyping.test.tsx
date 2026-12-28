import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AdvancedGenerationSettings } from './AdvancedGenerationSettings';
import { AspectRatioPicker } from './AspectRatioPicker';
import { useAppStore } from '@/store/appStore';

describe('typing a number in the generation settings', () => {
  beforeEach(() => {
    useAppStore.setState({ aspectRatio: 'custom', customWidth: 1024, customHeight: 1024 });
    useAppStore.getState().updateAdvancedGeneration({ seed: -1 });
  });

  it('a custom size can be typed digit by digit', async () => {
    render(<AspectRatioPicker />);
    const width = screen.getByLabelText<HTMLInputElement>('Custom width');
    await userEvent.clear(width);
    await userEvent.type(width, '1536');
    expect(width.value).toBe('1536');
    expect(useAppStore.getState().customWidth).toBe(1536);
  });

  it('a seed can be typed over, and stays inside what the backend takes', async () => {
    render(<AdvancedGenerationSettings />);
    const seed = screen.getByLabelText<HTMLInputElement>('Seed');
    await userEvent.clear(seed);
    await userEvent.type(seed, '99999999999');
    await userEvent.tab();
    expect(useAppStore.getState().advancedGeneration.seed).toBe(4294967295);
    await userEvent.clear(seed);
    await userEvent.type(seed, '-1');
    expect(useAppStore.getState().advancedGeneration.seed).toBe(-1);
  });
});
