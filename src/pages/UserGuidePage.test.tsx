import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { UserGuidePage } from './UserGuidePage';

afterEach(cleanup);

describe('UserGuidePage', () => {
  it('renders the guide from sharded sections', () => {
    render(<UserGuidePage />);

    expect(screen.getByRole('heading', { name: 'User Guide' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Start Here' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Generate' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Canvas' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Story' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Workflows' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Assets' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Troubleshooting' })).toBeInTheDocument();
    expect(screen.getByText(/OpenRouter key or Hugging Face token \(BYOK\)/i)).toBeInTheDocument();
  });

  // Step descriptions ran about 95 characters per line in the 670px column.
  it('holds guide step descriptions to a readable measure', () => {
    render(<UserGuidePage />);

    const description = screen.getByText(/Open Settings, choose AI & Models, then use User Accounts/);
    expect(description.className).toMatch(/max-w-\[\d+ch\]/);
  });

  it('exposes stable section anchors for deep links', () => {
    render(<UserGuidePage />);

    expect(screen.getByRole('region', { name: 'Start Here' })).toHaveAttribute('id', 'guide-start-here');
    expect(screen.getByRole('region', { name: 'Generate' })).toHaveAttribute('id', 'guide-generate');
    expect(screen.getByRole('region', { name: 'Timeline' })).toHaveAttribute('id', 'guide-timeline');
    expect(screen.getByRole('region', { name: 'Settings' })).toHaveAttribute('id', 'guide-settings');
  });

  it('names the Foundry in the intro as where models are installed', () => {
    render(<UserGuidePage />);
    expect(screen.getByText(/install and manage models in the Foundry/)).toBeInTheDocument();
  });
});
