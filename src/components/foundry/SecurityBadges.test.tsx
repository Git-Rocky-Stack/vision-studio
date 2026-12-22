import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SecurityBadges } from './SecurityBadges';

describe('SecurityBadges', () => {
  afterEach(cleanup);

  it('renders warning + gated badges for a risky model', () => {
    render(
      <SecurityBadges record={{ format: 'pickle', trust_remote_code: true, gated: true, nsfw: true }} />,
    );
    expect(screen.getByTestId('badge-pickle')).toHaveTextContent('Pickle');
    expect(screen.getByTestId('badge-trust-remote-code')).toHaveTextContent('Remote code');
    expect(screen.getByTestId('badge-gated')).toHaveTextContent('Gated');
    expect(screen.getByTestId('badge-nsfw')).toHaveTextContent('NSFW');
  });

  // The tone is the security-carrying part of these badges: a pickle or
  // remote-code model rendered in the reassuring tone reads as safe at a glance
  // while executing code at load time. Presence alone cannot catch that.
  it('renders the code-execution risks in the warning tone, not the safe one', () => {
    render(
      <SecurityBadges record={{ format: 'pickle', trust_remote_code: true, gated: true, nsfw: true }} />,
    );
    expect(screen.getByTestId('badge-pickle')).toHaveClass('text-status-warning');
    expect(screen.getByTestId('badge-trust-remote-code')).toHaveClass('text-status-warning');
    expect(screen.getByTestId('badge-nsfw')).toHaveClass('text-status-warning');
    // Gated is licence friction, not a security risk - it must stay informational.
    expect(screen.getByTestId('badge-gated')).toHaveClass('text-text-body');
    expect(screen.getByTestId('badge-gated')).not.toHaveClass('text-status-warning');
  });

  // License terms, not a security risk: informational, like Gated. The
  // backend derives license_category from the effective license
  // (foundry/schemas.py), so the OpenPose annotator and FLUX.1 [dev] carry it.
  it('marks a model whose license allows non-commercial use only', () => {
    render(<SecurityBadges record={{ format: 'pickle', license_category: 'non-commercial' }} />);
    const badge = screen.getByTestId('badge-non-commercial');
    expect(badge).toHaveTextContent('Non-commercial');
    expect(badge).toHaveAttribute('title', "Non-commercial use only under this model's license");
    expect(badge).toHaveClass('text-text-body');
  });

  it('does not mark a model under any other license', () => {
    render(<SecurityBadges record={{ format: 'safetensors', license_category: 'openrail' }} />);
    expect(screen.queryByTestId('badge-non-commercial')).not.toBeInTheDocument();
  });

  it('shows only the safetensors badge for a clean model', () => {
    render(
      <SecurityBadges record={{ format: 'safetensors', trust_remote_code: false, gated: false, nsfw: false }} />,
    );
    expect(screen.getByTestId('badge-safetensors')).toHaveTextContent('Safetensors');
    expect(screen.getByTestId('badge-safetensors')).toHaveClass('text-text-muted');
    expect(screen.queryByTestId('badge-pickle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('badge-trust-remote-code')).not.toBeInTheDocument();
    expect(screen.queryByTestId('badge-nsfw')).not.toBeInTheDocument();
  });
});
