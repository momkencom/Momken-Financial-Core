'use client';

import React, { useState } from 'react';
import { Building2, Plus, Globe, MapPin, Briefcase } from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexInteractiveGrid, GridColumn } from '@/components/apex/ApexInteractiveGrid';
import { Badge } from '@/components/ui/badge';

interface BranchRow {
  id: string;
  code: string;
  name: string;
  type: string;
  city: string;
  status: string;
}

export default function OrganizationPage() {
  const [branches, setBranches] = useState<BranchRow[]>([
    { id: 'b-1', code: 'HQ', name: 'Head Office', type: 'HEADQUARTERS', city: 'Riyadh', status: 'ACTIVE' },
    { id: 'b-2', code: 'JED', name: 'Western Operations', type: 'REGIONAL_BRANCH', city: 'Jeddah', status: 'ACTIVE' },
    { id: 'b-3', code: 'DMM', name: 'Eastern Hub', type: 'REGIONAL_BRANCH', city: 'Dammam', status: 'ACTIVE' },
  ]);

  const branchColumns: GridColumn<BranchRow>[] = [
    { key: 'code', label: 'Branch Code', width: '130px' },
    { key: 'name', label: 'Branch Name', width: '220px' },
    {
      key: 'type',
      label: 'Unit Type',
      type: 'select',
      width: '160px',
      options: [
        { value: 'HEADQUARTERS', label: 'Headquarters' },
        { value: 'REGIONAL_BRANCH', label: 'Regional Branch' },
        { value: 'LOGISTICS_HUB', label: 'Logistics Hub' },
      ],
    },
    { key: 'city', label: 'City / Jurisdiction', width: '150px' },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      width: '110px',
      options: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'INACTIVE', label: 'Inactive' },
      ],
      render: (val) => <Badge variant={val === 'ACTIVE' ? 'success' : 'secondary'}>{val}</Badge>,
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Organization' }]}
        title="Organization Hierarchy & Operating Branches"
        subtitle="Manage multi-company corporate entities, legal jurisdictions, and branch operating units for ABAC scoping."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <span className="text-xs text-slate-400 block">Primary Company</span>
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Momken, Inc. (MAIN)</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400">
            <Briefcase className="h-5 w-5" />
          </div>
          <div>
            <span className="text-xs text-slate-400 block">Legal Entity</span>
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Momken Holding KSA</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-400">
            <MapPin className="h-5 w-5" />
          </div>
          <div>
            <span className="text-xs text-slate-400 block">Active Operating Branches</span>
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">3 Authorized</span>
          </div>
        </div>
      </div>

      <ApexInteractiveGrid
        columns={branchColumns}
        initialData={branches}
        title="Operating Branches (Interactive Grid)"
        subtitle="Manage branch codes and names in-line. Users can be restricted to specific branches via ABAC scoping."
        onSave={(changes) => {
          console.log('Saved branches:', changes);
        }}
      />
    </div>
  );
}
