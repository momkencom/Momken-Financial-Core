'use client';

import React, { useState } from 'react';
import { Keyboard, Layers, Zap } from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexInteractiveGrid, GridColumn } from '@/components/apex/ApexInteractiveGrid';
import { Badge } from '@/components/ui/badge';

interface SampleTransaction {
  id: string;
  trxNumber: string;
  category: string;
  department: string;
  entryDate: string;
  amount: number;
  taxAmount: number;
  isTaxable: boolean;
  status: string;
}

export default function InteractiveGridDemoPage() {
  const [sandboxStatus, setSandboxStatus] = useState<string | null>(null);
  const [data, setData] = useState<SampleTransaction[]>([
    {
      id: 'tx-1',
      trxNumber: 'TRX-9001',
      category: 'Software Subscriptions',
      department: 'Engineering',
      entryDate: '2026-12-01',
      amount: 4500.0,
      taxAmount: 675.0,
      isTaxable: true,
      status: 'APPROVED',
    },
    {
      id: 'tx-2',
      trxNumber: 'TRX-9002',
      category: 'Office Equipment',
      department: 'Operations',
      entryDate: '2026-12-05',
      amount: 12200.0,
      taxAmount: 1830.0,
      isTaxable: true,
      status: 'PENDING',
    },
    {
      id: 'tx-3',
      trxNumber: 'TRX-9003',
      category: 'Cloud Hosting & Infra',
      department: 'Engineering',
      entryDate: '2026-12-10',
      amount: 8900.0,
      taxAmount: 0.0,
      isTaxable: false,
      status: 'APPROVED',
    },
    {
      id: 'tx-4',
      trxNumber: 'TRX-9004',
      category: 'Legal & Compliance Audit',
      department: 'Legal',
      entryDate: '2026-12-15',
      amount: 15000.0,
      taxAmount: 2250.0,
      isTaxable: true,
      status: 'APPROVED',
    },
    {
      id: 'tx-5',
      trxNumber: 'TRX-9005',
      category: 'Marketing Campaigns',
      department: 'Growth',
      entryDate: '2026-12-18',
      amount: 6200.0,
      taxAmount: 930.0,
      isTaxable: true,
      status: 'PENDING',
    },
  ]);

  const columns: GridColumn<SampleTransaction>[] = [
    { key: 'trxNumber', label: 'Transaction #', width: '130px', editable: false },
    { key: 'category', label: 'Category', type: 'text', width: '200px' },
    {
      key: 'department',
      label: 'Department',
      type: 'select',
      width: '140px',
      options: [
        { value: 'Engineering', label: 'Engineering' },
        { value: 'Operations', label: 'Operations' },
        { value: 'Legal', label: 'Legal' },
        { value: 'Growth', label: 'Growth' },
        { value: 'Finance', label: 'Finance' },
      ],
    },
    { key: 'entryDate', label: 'Date', type: 'date', width: '120px' },
    {
      key: 'amount',
      label: 'Base Amount (SAR)',
      type: 'currency',
      align: 'right',
      aggregate: 'sum',
      width: '150px',
    },
    {
      key: 'taxAmount',
      label: 'Tax (SAR)',
      type: 'currency',
      align: 'right',
      aggregate: 'sum',
      width: '120px',
    },
    { key: 'isTaxable', label: 'Taxable', type: 'boolean', width: '90px', align: 'center' },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      width: '120px',
      options: [
        { value: 'APPROVED', label: 'Approved' },
        { value: 'PENDING', label: 'Pending' },
        { value: 'REJECTED', label: 'Rejected' },
      ],
      render: (val) => (
        <Badge variant={val === 'APPROVED' ? 'success' : val === 'PENDING' ? 'warning' : 'destructive'}>
          {val}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Interactive Grid Studio' }]}
        title="Oracle APEX Interactive Grid Studio"
        subtitle="Client-side component sandbox for testing inline editing, batch change tracking, filtering, sorting, and CSV export."
        actions={<Badge variant="warning">Local UI Sandbox</Badge>}
      />

      <div className="rounded-lg border border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
        This studio uses local browser sample rows only so you can test the Interactive Grid UX without modifying ledger data. For live financial records, use <strong>Accounting &amp; Ledger</strong>.
      </div>

      {sandboxStatus && (
        <div role="status" className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200">
          {sandboxStatus}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
            <Zap className="h-4 w-4 text-emerald-600" />
            In-Line Cell Editing
          </div>
          <p className="text-xs text-slate-500">
            Double-click any editable cell to modify text, number, date, boolean, and select values in place.
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
            <Keyboard className="h-4 w-4 text-sky-600" />
            Keyboard Workflow
          </div>
          <p className="text-xs text-slate-500">
            Advance with Tab, commit edits with Enter, and cancel inline edits with Esc.
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
            <Layers className="h-4 w-4 text-purple-600" />
            Batch Tracking
          </div>
          <p className="text-xs text-slate-500">
            Changes are tracked locally as New (*), Modified (●), and Deleted (×) before applying.
          </p>
        </div>
      </div>

      <ApexInteractiveGrid
        columns={columns}
        initialData={data}
        title="Sandbox Expenditure Grid"
        subtitle="Edits apply strictly in browser memory for UX testing."
        onSave={({ modified, added, deleted }) => {
          setData((prev) => {
            const deletedSet = new Set(deleted);
            const modMap = new Map(modified.map((r) => [r.id, r]));
            const remaining = prev
              .filter((r) => !deletedSet.has(r.id))
              .map((r) => modMap.get(r.id) ?? r);
            return [...added, ...remaining];
          });
          setSandboxStatus(
            `Applied locally in sandbox: ${added.length} added, ${modified.length} modified, ${deleted.length} deleted.`,
          );
        }}
      />
    </div>
  );
}
