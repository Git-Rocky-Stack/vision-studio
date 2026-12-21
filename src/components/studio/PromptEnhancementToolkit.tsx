import { memo } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/utils/cn';

interface PromptEnhancementToolkitProps {
  onEnhance: () => void;
  onExpand: () => void;
  onNegativeSuggest: () => void;
  onStyleTransfer: () => void;
  isEnhancing?: boolean;
  isExpanding?: boolean;
  isNegativeSuggesting?: boolean;
  isStyleTransferActive?: boolean;
}

interface ToolButtonConfig {
  id: string;
  label: string;
  onClick: () => void;
  isLoading: boolean;
  description: string;
  /** Set only on the one tool that toggles a panel open. */
  isActive?: boolean;
}

/**
 * The four prompt tools as one 2x2 bank of word buttons: AI Enhance, Style
 * Transfer, Expand and Negatives (suggest negative prompt terms; the short
 * label keeps the bank two columns wide in the dock). A running tool shows the busy LED and
 * "Working" in place of its label; Style Transfer is a toggle and carries
 * aria-pressed with the selected cap while its preset row is open.
 */
export const PromptEnhancementToolkit = memo(
  function PromptEnhancementToolkit({
    onEnhance,
    onExpand,
    onNegativeSuggest,
    onStyleTransfer,
    isEnhancing = false,
    isExpanding = false,
    isNegativeSuggesting = false,
    isStyleTransferActive = false,
  }: PromptEnhancementToolkitProps) {
    const tools: ToolButtonConfig[] = [
      {
        id: 'enhance',
        label: 'AI Enhance',
        onClick: onEnhance,
        isLoading: isEnhancing,
        description: 'Automatically improve prompt quality with AI',
      },
      {
        id: 'style-transfer',
        label: 'Style Transfer',
        onClick: onStyleTransfer,
        isLoading: false,
        description: 'Apply artistic style modifiers to prompt',
        isActive: isStyleTransferActive,
      },
      {
        id: 'expand',
        label: 'Expand',
        onClick: onExpand,
        isLoading: isExpanding,
        description: 'Expand prompt with additional detail keywords',
      },
      {
        id: 'negative-suggest',
        label: 'Negatives',
        onClick: onNegativeSuggest,
        isLoading: isNegativeSuggesting,
        description: 'Generate smart negative prompt suggestions',
      },
    ];

    return (
      <div className="grid grid-cols-2 gap-2">
        {tools.map((tool) => (
          <Button
            key={tool.id}
            type="button"
            variant="secondary"
            size="sm"
            fullWidth
            onClick={tool.onClick}
            isLoading={tool.isLoading}
            title={tool.description}
            aria-pressed={tool.isActive === undefined ? undefined : tool.isActive}
            className={cn(tool.isActive && 'selected-cap text-accent-primary')}
          >
            {tool.label}
          </Button>
        ))}
      </div>
    );
  },
);
