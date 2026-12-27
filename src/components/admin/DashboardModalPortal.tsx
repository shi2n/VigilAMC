'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface DashboardModalPortalProps {
  children: React.ReactNode;
  /** Optional extra class on the portal wrapper (defaults to inheriting dashboard liquid-glass tokens). */
  className?: string;
}

/**
 * Renders dashboard / super-admin modals, drawers, and lightboxes directly into
 * `document.body` so they can never be clipped by ancestor `overflow-hidden`,
 * `backdrop-filter` glass panels, or lower `<main>` stacking contexts, and
 * always paint cleanly above the left sidebar and top bar.
 */
export function DashboardModalPortal({
  children,
  className = 'dashboard-liquid-glass',
}: DashboardModalPortalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === 'undefined') {
    return null;
  }

  return createPortal(<div className={className}>{children}</div>, document.body);
}
