import type { ReactNode } from 'react';

interface UserGuideSectionProps {
  id: string;
  title: string;
  summary: string;
  children: ReactNode;
}

export function UserGuideSection({ id, title, summary, children }: UserGuideSectionProps) {
  return (
    // A labelled <section> is a region landmark by itself.
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="border-b border-border py-6 first:pt-0 last:border-b-0"
    >
      <div className="max-w-3xl">
        <h3 id={`${id}-heading`} className="type-section">
          {title}
        </h3>
        <p className="mt-1 text-text-body">{summary}</p>
        <div className="mt-4 space-y-3 text-text-body">{children}</div>
      </div>
    </section>
  );
}
