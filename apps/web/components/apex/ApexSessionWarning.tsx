'use client';

import React, { useState, useEffect } from 'react';
import { Clock, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface ApexSessionWarningProps {
  warningThresholdSeconds?: number;
  totalSessionSeconds?: number;
}

export function ApexSessionWarning({
  warningThresholdSeconds = 120, // 2 minutes
  totalSessionSeconds = 900, // 15 minutes
}: ApexSessionWarningProps) {
  const [secondsLeft, setSecondsLeft] = useState(totalSessionSeconds);
  const [isExtending, setIsExtending] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleExtend = async () => {
    setIsExtending(true);
    try {
      await fetch('/api/auth/me'); // Ping auth session
      setSecondsLeft(totalSessionSeconds);
    } catch {
      // Ignored
    } finally {
      setIsExtending(false);
    }
  };

  if (secondsLeft > warningThresholdSeconds) return null;

  return (
    <div className="w-full bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3 animate-in slide-in-from-top-2 duration-300">
      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 animate-pulse" />
        <span>
          Idle session timeout warning: Your active administrative session will expire in{' '}
          <strong className="font-mono tabular-nums">{secondsLeft}s</strong>.
        </span>
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={handleExtend}
        disabled={isExtending}
        className="h-7 text-xs bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100 dark:border-amber-700 gap-1.5"
      >
        <RefreshCw className={`h-3 w-3 ${isExtending ? 'animate-spin' : ''}`} />
        Extend Session
      </Button>
    </div>
  );
}
