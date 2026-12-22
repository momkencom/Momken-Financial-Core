'use client';

import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { Building2, BriefcaseBusiness, MapPin, Plus, RefreshCw, AlertCircle } from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { apiFetch } from '@/lib/api';

type OrgUnit = { id: string; code: string; name: string; isActive?: boolean };
type Company = OrgUnit & { _count?: { legalEntities: number; branches: number; memberships: number } };
type Resource = 'companies' | 'legal-entities' | 'branches';

const resources: { key: Resource; title: string; description: string; icon: React.ElementType; endpoint: string }[] = [
  { key: 'companies', title: 'Companies', description: 'Companies available in this installation.', icon: Building2, endpoint: '/api/organization/companies' },
  { key: 'legal-entities', title: 'Legal entities', description: 'Legal entities registered in the active company.', icon: BriefcaseBusiness, endpoint: '/api/organization/legal-entities' },
  { key: 'branches', title: 'Operating branches', description: 'Branches within the active company.', icon: MapPin, endpoint: '/api/organization/branches' },
];

async function csrfHeaders(): Promise<HeadersInit> {
  const response = await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('Could not obtain a security token. Refresh and try again.');
  const payload = await response.json() as { csrfToken?: string };
  if (!payload.csrfToken) throw new Error('The security token response was incomplete.');
  return { 'x-mfc-csrf': payload.csrfToken };
}

export default function OrganizationPage() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [legalEntities, setLegalEntities] = useState<OrgUnit[] | null>(null);
  const [branches, setBranches] = useState<OrgUnit[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Resource | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const results = await Promise.all([
      apiFetch<Company[]>('/api/organization/companies'),
      apiFetch<OrgUnit[]>('/api/organization/legal-entities'),
      apiFetch<OrgUnit[]>('/api/organization/branches'),
    ]);
    const nextErrors: string[] = [];
    if (!results[0].data) nextErrors.push(`Companies: ${results[0].error ?? 'unavailable'}`);
    if (!results[1].data) nextErrors.push(`Legal entities: ${results[1].error ?? 'unavailable'}`);
    if (!results[2].data) nextErrors.push(`Branches: ${results[2].error ?? 'unavailable'}`);
    setCompanies(results[0].data ?? null);
    setLegalEntities(results[1].data ?? null);
    setBranches(results[2].data ?? null);
    setErrors(nextErrors);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load, refreshKey]);

  async function createUnit(event: FormEvent<HTMLFormElement>, resource: Resource) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const code = String(formData.get('code') ?? '').trim();
    const name = String(formData.get('name') ?? '').trim();
    if (!code || !name) return;
    setSaving(resource);
    setNotice(null);
    try {
      const headers = await csrfHeaders();
      const endpoint = resources.find((item) => item.key === resource)!.endpoint;
      const result = await apiFetch<OrgUnit>(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ code, name }),
      });
      if (!result.data) throw new Error(result.error ?? 'The record could not be created.');
      form.reset();
      setNotice(`${resources.find((item) => item.key === resource)!.title.slice(0, -1)} created successfully.`);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The request could not be completed.');
    } finally {
      setSaving(null);
    }
  }

  const sections: { key: Resource; items: OrgUnit[] | null }[] = [
    { key: 'companies', items: companies },
    { key: 'legal-entities', items: legalEntities },
    { key: 'branches', items: branches },
  ];

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6">
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Organization' }]}
        title="Organization"
        subtitle="Live company, legal-entity, and branch records from the active installation."
        actions={<Button variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} className="gap-2"><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh</Button>}
      />

      {errors.length > 0 && (
        <section role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <div className="flex items-center gap-2 font-semibold"><AlertCircle className="h-4 w-4" aria-hidden="true" />Some organization data is unavailable</div>
          <ul className="mt-2 list-inside list-disc text-xs">{errors.map((error) => <li key={error}>{error}</li>)}</ul>
        </section>
      )}
      {notice && <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">{notice}</p>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {sections.map(({ key, items }) => {
          const resource = resources.find((item) => item.key === key)!;
          const Icon = resource.icon;
          return (
            <section key={key} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900" aria-labelledby={`${key}-title`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2"><span className="rounded-lg bg-slate-100 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200"><Icon className="h-4 w-4" aria-hidden="true" /></span><h2 id={`${key}-title`} className="text-sm font-semibold">{resource.title}</h2></div>
                <Badge variant="secondary">{loading && items === null ? '…' : items?.length ?? '—'}</Badge>
              </div>
              <p className="mt-2 text-xs text-slate-500">{resource.description}</p>
              {key === 'companies' && companies && companies.length > 0 && (
                <div className="mt-3 space-y-2">
                  {companies.map((company) => <div key={company.id} className="rounded-md bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950/60"><div className="flex items-center justify-between gap-2"><span className="font-medium">{company.name}</span><Badge variant={company.isActive === false ? 'secondary' : 'success'}>{company.isActive === false ? 'Inactive' : 'Active'}</Badge></div><p className="mt-1 text-slate-500">{company.code} · {company._count?.legalEntities ?? 0} legal entities · {company._count?.branches ?? 0} branches · {company._count?.memberships ?? 0} members</p></div>)}
                </div>
              )}
              {key !== 'companies' && (
                <div className="mt-3 space-y-2">
                  {items?.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950/60"><span className="min-w-0 truncate font-medium">{item.name}</span><span className="shrink-0 font-mono text-slate-500">{item.code}</span></div>)}
                  {items?.length === 0 && <p className="py-3 text-center text-xs text-slate-500">No records yet.</p>}
                </div>
              )}
              {items === null && !loading && <p className="mt-3 text-xs text-slate-500">Records could not be loaded.</p>}
              {loading && items === null && <div className="mt-3 h-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800" aria-label="Loading records" />}
              <form className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800" onSubmit={(event) => void createUnit(event, key)}>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add {resource.title.slice(0, -1).toLowerCase()}</p>
                <div className="grid grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] gap-2">
                  <label className="sr-only" htmlFor={`${key}-code`}>Code</label>
                  <input id={`${key}-code`} name="code" required maxLength={40} placeholder="Code" className="h-9 min-w-0 rounded-md border border-slate-300 bg-transparent px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-slate-700" />
                  <label className="sr-only" htmlFor={`${key}-name`}>Name</label>
                  <input id={`${key}-name`} name="name" required maxLength={200} placeholder="Name" className="h-9 min-w-0 rounded-md border border-slate-300 bg-transparent px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-slate-700" />
                </div>
                <Button type="submit" size="sm" className="w-full gap-2" disabled={saving !== null || loading}><Plus className="h-3.5 w-3.5" aria-hidden="true" />{saving === key ? 'Saving…' : 'Create record'}</Button>
              </form>
            </section>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">Changes are permission-checked by the API and protected with a CSRF token. If a section is unavailable, check the active company membership and organization permissions.</p>
    </main>
  );
}
