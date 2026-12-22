'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { FileQuestion, Home } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="space-y-6">
      <ApexPageHeader
        title="Page Not Found"
        subtitle="The requested ledger module or record does not exist or has been archived."
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: '404 Error' },
        ]}
      />
      <div className="bg-card border border-border rounded-lg p-12 text-center max-w-xl mx-auto space-y-4">
        <div className="w-16 h-16 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto">
          <FileQuestion className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight">Resource Not Found (HTTP 404)</h2>
        <p className="text-muted-foreground text-sm">
          You may have followed an outdated link or entered a ledger ID that does not exist in the active organizational domain.
        </p>
        <div className="pt-4 flex justify-center gap-3">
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
