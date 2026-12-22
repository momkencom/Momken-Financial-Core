'use client';

import React, { useState } from 'react';
import { ShieldCheck, Key, FileCheck, Award, Upload, Check, AlertCircle } from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexFormRegion, ApexFormField, ApexFormActions } from '@/components/apex/ApexForm';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export default function SecurityPage() {
  const [licenseInstalled, setLicenseInstalled] = useState(true);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Security & MFA' }]}
        title="Security, MFA Policies & Local Licensing"
        subtitle="Manage company-wide single-use TOTP multi-factor authentication and Ed25519 cryptographically signed local offline licenses."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card 1: TOTP MFA */}
        <ApexFormRegion
          title="Two-Factor Authentication (TOTP)"
          subtitle="RFC 6238 compliant authenticator with single-use codes and recovery keys"
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Key className="h-4 w-4 text-emerald-600" />
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                    Authenticator App
                  </span>
                  <span className="text-slate-400">Google Authenticator, Microsoft Authenticator, 1Password</span>
                </div>
              </div>
              <Badge variant="outline">Not Enrolled</Badge>
            </div>

            <p className="text-slate-500">
              When enabled, your account requires a 6-digit code upon sign-in. Backed by salted scrypt and encrypted at rest using AES-256-GCM.
            </p>

            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">
              Enroll Authenticator App
            </Button>
          </div>
        </ApexFormRegion>

        {/* Card 2: Local Ed25519 Licensing */}
        <ApexFormRegion
          title="Local Offline Licensing & Entitlements"
          subtitle="Cryptographically verified via Ed25519 signature without cloud dependencies"
        >
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">License Edition</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">ENTERPRISE CORE</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Status</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                <Check className="h-3.5 w-3.5" /> Valid & Signature Verified
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Active Companies Quota</span>
              <span className="font-mono text-slate-900 dark:text-slate-100">1 of 10 used</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Active Users Quota</span>
              <span className="font-mono text-slate-900 dark:text-slate-100">3 of 50 used</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Expiration</span>
              <span className="font-mono text-slate-900 dark:text-slate-100">2027-12-31</span>
            </div>

            <div className="pt-2">
              <Button variant="outline" size="sm" className="text-xs gap-1.5">
                <Upload className="h-3.5 w-3.5" /> Install License Envelope
              </Button>
            </div>
          </div>
        </ApexFormRegion>
      </div>
    </div>
  );
}
