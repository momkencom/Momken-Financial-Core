'use client';

import React, { useEffect, useState } from 'react';
import { Clock, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from './AuthProvider';

export function ApexSessionWarning() {
  const { session, extendSession, refreshAuth } = useAuth();
  const timing = session?.session;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [isExtending, setIsExtending] = useState(false);
  const [extendError, setExtendError] = useState<string | null>(null);

  useEffect(() => {
    if (!timing) {
      setSecondsLeft(null);
      return;
    }

    const serverNowMs = new Date(timing.serverNow).getTime();
    const expiresAtMs = new Date(timing.expiresAt).getTime();
    const skewMs = Number.isFinite(serverNowMs) ? serverNowMs - Date.now() : 0;

    const tick = () => {
      const remaining = Math.max(0, Math.floor((expiresAtMs - (Date.now() + skewMs)) / 1000));
      setSecondsLeft(remaining);
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [timing]);

  if (!timing || secondsLeft === null || secondsLeft > timing.idleWarningSeconds) {
    return null;
  }

  const handleExtend = async () => {
    setIsExtending(true);
    setExtendError(null);
    const res = await extendSession();
    if (!res.ok) {
      setExtendError(res.error || 'Could not extend session.');
    }
    setIsExtending(false);
  };

  return (
    <div
      role="status"
      className="w-full bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
        <span>
          {secondsLeft === 0 ? (
            'Your session has expired due to inactivity.'
          ) : (
            <>
              Idle session timeout warning: your active session will expire in{' '}
              <strong className="font-mono tabular-nums">{secondsLeft}s</strong>.
            </>
          )}
          {extendError ? <span className="ms-2 text-rose-700 dark:text-rose-300">{extendError}</span> : null}
        </span>
      </div>
      {secondsLeft === 0 ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void refreshAuth()}
          className="h-7 text-xs bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100 dark:border-amber-700"
        >
          Sign In Again
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void handleExtend()}
          disabled={isExtending}
          className="h-7 text-xs bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100 dark:border-amber-700 gap-1.5"
        >
          <RefreshCw className={`h-3 w-3 ${isExtending ? 'animate-spin' : ''}`} aria-hidden="true" />
          {isExtending ? 'Extending…' : 'Extend Session'}
        </Button>
      )}
    </div>
  );
}
