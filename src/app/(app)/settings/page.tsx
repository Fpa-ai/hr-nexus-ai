'use client';

import { Suspense } from 'react';
import SettingsPage from './settings-client';

export default function SettingsRoute() {
  return (
    <Suspense
      fallback={
        <div className="py-10 text-sm text-ink-muted">Loading settings…</div>
      }
    >
      <SettingsPage />
    </Suspense>
  );
}
