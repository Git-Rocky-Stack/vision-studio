import type { ReactNode } from 'react';

interface GuideStep {
  title: string;
  description: ReactNode;
}

interface GuideStepListProps {
  steps: GuideStep[];
}

export function GuideStepList({ steps }: GuideStepListProps) {
  return (
    <ol className="space-y-3">
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-3 rounded-sm border border-border bg-elevated px-4 py-4">
          <span className="w-5 flex-shrink-0 pt-0.5 data-mono text-text-muted">{index + 1}</span>
          <div className="min-w-0">
            <p className="type-section">{step.title}</p>
            <div className="mt-1 max-w-[70ch] text-text-body">{step.description}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}
