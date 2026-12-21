import type { ReactNode } from 'react';

interface GuideListProps {
  items: ReactNode[];
}

export function GuideList({ items }: GuideListProps) {
  return (
    <ul className="space-y-2">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}
