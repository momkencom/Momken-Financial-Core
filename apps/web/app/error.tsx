'use client';

import React, { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import Link from 'next/link';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Application Error:', error);
  }, [error]);

  return (
    <div className="space-y-6">
      <ApexPageHeader
        title="System Exception"
        subtitle="An unexpected runtime error occurred while processing the financial ledger or cryptographic verification."
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: 'System Error' },
        ]}
      />
      <div className="bg-card border border-border rounded-lg p-12 text-center max-w-xl mx-auto space-y-4">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight">Execution Halted (HTTP 500)</h2>
        <p className="text-muted-foreground text-sm font-mono bg-muted p-3 rounded text-left overflow-x-auto">
          {error.message || 'Unknown server runtime exception'}
          {error.digest && <span className="block text-xs text-muted-foreground mt-1">Digest: {error.digest}</span>}
        </p>
        <div className="pt-4 flex justify-center gap-3">
          <Button onClick={() => reset()} variant="outline">
            <RefreshCw className="w-4 h-4 mr-2" />
            Retry Operation
          </Button>
          <Button asChild>
            <Link href="/">
              <Home className="w-4 h-4 mr-2" />
              Return to Dashboard
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
