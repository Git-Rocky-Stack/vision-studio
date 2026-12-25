import { describe, expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CompactImageDropZone } from './CompactImageDropZone';

describe('CompactImageDropZone', () => {
  afterEach(cleanup);
  it('renders the label', () => {
    render(<CompactImageDropZone label="Start Frame" image={null} onImageChange={() => {}} />);
    expect(screen.getByText('Start Frame')).toBeInTheDocument();
  });

  it('shows upload prompt when no image', () => {
    render(<CompactImageDropZone label="Start Frame" image={null} onImageChange={() => {}} />);
    expect(screen.getByText('Drop image or click')).toBeInTheDocument();
  });

  it('shows preview when image is provided', () => {
    render(<CompactImageDropZone label="Start Frame" image="data:image/png;base64,test" onImageChange={() => {}} />);
    expect(screen.getByAltText('Start Frame')).toBeInTheDocument();
  });

  it('shows remove button when image is present', () => {
    render(<CompactImageDropZone label="Start Frame" image="data:image/png;base64,test" onImageChange={() => {}} />);
    expect(screen.getByLabelText('Remove Start Frame')).toBeInTheDocument();
  });

  it('calls onImageChange with null when remove is clicked', async () => {
    const onChange = vi.fn();
    render(<CompactImageDropZone label="Start Frame" image="data:image/png;base64,test" onImageChange={onChange} />);
    await userEvent.setup().click(screen.getByLabelText('Remove Start Frame'));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  describe('choosing a file', () => {
    const file = (type: string, size = 4) => {
      const chosen = new File(['data'], 'frame', { type });
      Object.defineProperty(chosen, 'size', { value: size });
      return chosen;
    };
    const drop = (chosen: File) =>
      fireEvent.drop(screen.getByRole('button', { name: 'Upload Start Frame' }), { dataTransfer: { files: [chosen] } });

    it.each(['image/png', 'image/jpeg', 'image/webp'])('takes a %s image', async (type) => {
      const onChange = vi.fn();
      render(<CompactImageDropZone label="Start Frame" image={null} onImageChange={onChange} />);
      drop(file(type));
      await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.stringContaining(`data:${type};base64,`)));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it.each([
      ['a format the backend does not decode', file('image/gif'), 'Use a PNG, JPEG or WebP image.'],
      ['an image over the limit', file('image/png', 24 * 1024 * 1024 + 1), 'This image is over 24 MB. Use a smaller one.'],
    ])('refuses %s and says why', (_name, chosen, message) => {
      const onChange = vi.fn();
      render(<CompactImageDropZone label="Start Frame" image={null} onImageChange={onChange} />);
      drop(chosen);
      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('clears the message once a usable image is chosen', async () => {
      const onChange = vi.fn();
      render(<CompactImageDropZone label="Start Frame" image={null} onImageChange={onChange} />);
      drop(file('image/gif'));
      drop(file('image/png'));
      await waitFor(() => expect(onChange).toHaveBeenCalled());
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('labels the file input with its visible label, with or without an image', () => {
    const { rerender } = render(<CompactImageDropZone label="Start Frame" image={null} onImageChange={() => {}} />);
    expect(screen.getByLabelText('Start Frame')).toHaveAttribute('type', 'file');
    rerender(<CompactImageDropZone label="Start Frame" image="data:image/png;base64,test" onImageChange={() => {}} />);
    expect(screen.getByLabelText('Start Frame')).toHaveAttribute('type', 'file');
  });
});
