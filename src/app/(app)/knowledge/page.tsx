'use client';

import { Suspense } from 'react';
import KnowledgePage from './knowledge-client';

export default function KnowledgeRoute() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl py-10 text-sm text-ink-muted">Loading knowledge base…</div>
      }
    >
      <KnowledgePage />
    </Suspense>
  );
}
