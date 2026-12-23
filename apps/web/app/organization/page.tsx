'use client';

import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BriefcaseBusiness,
  Building2,
  Check,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { useAuth } from '@/components/apex/AuthProvider';
import { useI18n } from '@/components/apex/I18nProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiFetch, apiMutate } from '@/lib/api';

type OrgUnit = { id: string; code: string; name: string; isActive?: boolean };
type Company = OrgUnit & { _count?: { legalEntities: number; branches: number; memberships: number } };
type Resource = 'companies' | 'legal-entities' | 'branches';

const resources: {
  key: Resource;
  title: string;
  singular: string;
  description: string;
  icon: React.ElementType;
  endpoint: string;
}[] = [
  {
    key: 'companies',
    title: 'Companies',
    singular: 'Company',
    description: 'Companies available in this installation.',
    icon: Building2,
    endpoint: '/api/organization/companies',
  },
  {
    key: 'legal-entities',
    title: 'Legal entities',
    singular: 'Legal entity',
    description: 'Legal entities registered in the active company.',
    icon: BriefcaseBusiness,
    endpoint: '/api/organization/legal-entities',
  },
  {
    key: 'branches',
    title: 'Operating branches',
    singular: 'Operating branch',
    description: 'Branches within the active company.',
    icon: MapPin,
    endpoint: '/api/organization/branches',
  },
];

export default function OrganizationPage() {
  const { refreshAuth } = useAuth();
  const { t } = useI18n();
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [legalEntities, setLegalEntities] = useState<OrgUnit[] | null>(null);
  const [branches, setBranches] = useState<OrgUnit[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [editing, setEditing] = useState<{ resource: Resource; id: string; code: string; name: string } | null>(null);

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

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function createUnit(event: FormEvent<HTMLFormElement>, resource: Resource) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const code = String(formData.get('code') ?? '').trim().toUpperCase();
    const name = String(formData.get('name') ?? '').trim();
    if (!code || !name) return;

    const meta = resources.find((item) => item.key === resource)!;
    setSaving(resource);
    setNotice(null);

    const result = await apiMutate<OrgUnit>(meta.endpoint, {
      method: 'POST',
      body: JSON.stringify({ code, name }),
    });
    if (!result.data) {
      setNotice({ kind: 'err', text: result.error ?? `Could not create ${meta.singular.toLowerCase()}.` });
    } else {
      form.reset();
      setNotice({ kind: 'ok', text: `${meta.singular} created successfully.` });
      setRefreshKey((value) => value + 1);
      if (resource === 'companies') {
        await refreshAuth();
      }
    }
    setSaving(null);
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const meta = resources.find((item) => item.key === editing.resource)!;
    setSaving(editing.id);
    setNotice(null);

    const result = await apiMutate<OrgUnit>(`${meta.endpoint}/${editing.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ code: editing.code.trim().toUpperCase(), name: editing.name.trim() }),
    });
    if (!result.data) {
      setNotice({ kind: 'err', text: result.error ?? `Could not update ${meta.singular.toLowerCase()}.` });
    } else {
      setEditing(null);
      setNotice({ kind: 'ok', text: `${meta.singular} updated.` });
      setRefreshKey((value) => value + 1);
      if (editing.resource === 'companies') {
        await refreshAuth();
      }
    }
    setSaving(null);
  }

  async function toggleCompanyStatus(company: Company) {
    setSaving(company.id);
    setNotice(null);
    const result = await apiMutate<Company>(`/api/organization/companies/${company.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: company.isActive === false }),
    });
    if (!result.data) {
      setNotice({ kind: 'err', text: result.error ?? 'Could not update company status.' });
    } else {
      setNotice({ kind: 'ok', text: `Company ${company.isActive === false ? 'activated' : 'deactivated'}.` });
      setRefreshKey((value) => value + 1);
      await refreshAuth();
    }
    setSaving(null);
  }

  async function deleteUnit(resource: 'legal-entities' | 'branches', unit: OrgUnit) {
    const meta = resources.find((item) => item.key === resource)!;
    setSaving(unit.id);
    setNotice(null);
    const result = await apiMutate(`${meta.endpoint}/${unit.id}`, { method: 'DELETE' });
    if (result.error) {
      setNotice({ kind: 'err', text: result.error });
    } else {
      setNotice({ kind: 'ok', text: `${meta.singular} "${unit.name}" deleted.` });
      setRefreshKey((value) => value + 1);
    }
    setSaving(null);
  }

  const sections: { key: Resource; items: OrgUnit[] | null }[] = [
    { key: 'companies', items: companies },
    { key: 'legal-entities', items: legalEntities },
    { key: 'branches', items: branches },
  ];

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6">
      <ApexPageHeader
        breadcrumbs={[{ label: t.home, href: '/' }, { label: t.organization }]}
        title={t.orgTitle}
        subtitle={t.orgSubtitle}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((value) => value + 1)}
            disabled={loading}
            className="gap-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {t.refresh}
          </Button>
        }
      />

      {errors.length > 0 && (
        <section
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            Some organization data is unavailable
          </div>
          <ul className="mt-2 list-inside list-disc text-xs">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </section>
      )}

      {notice && (
        <p
          role={notice.kind === 'err' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-xs ${
            notice.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {notice.kind === 'ok' ? <Check className="h-4 w-4 shrink-0 text-emerald-600" /> : <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />}
          <span>{notice.text}</span>
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {sections.map(({ key, items }) => {
          const resource = resources.find((item) => item.key === key)!;
          const Icon = resource.icon;
          return (
            <section
              key={key}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 flex flex-col"
              aria-labelledby={`${key}-title`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-slate-100 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 id={`${key}-title`} className="text-sm font-semibold">
                    {resource.title}
                  </h2>
                </div>
                <Badge variant="secondary">{loading && items === null ? '…' : items?.length ?? '—'}</Badge>
              </div>
              <p className="mt-2 text-xs text-slate-500">{resource.description}</p>

              <div className="mt-3 space-y-2 flex-1">
                {key === 'companies' &&
                  companies?.map((company) => {
                    const isEditing = editing?.resource === 'companies' && editing.id === company.id;
                    if (isEditing && editing) {
                      return (
                        <form key={company.id} onSubmit={saveEdit} className="rounded-md border border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20 p-2 space-y-2 text-xs">
                          <div className="grid grid-cols-[0.7fr_1.3fr] gap-2">
                            <input
                              value={editing.code}
                              onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                              required
                              maxLength={40}
                              className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs"
                            />
                            <input
                              value={editing.name}
                              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                              required
                              maxLength={200}
                              className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                            />
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <Button type="button" size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setEditing(null)}>
                              <X className="h-3 w-3" />
                            </Button>
                            <Button type="submit" size="sm" disabled={saving === company.id} className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white">
                              Save
                            </Button>
                          </div>
                        </form>
                      );
                    }
                    return (
                      <div key={company.id} className="rounded-md bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950/60 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium truncate">{company.name}</span>
                          <Badge variant={company.isActive === false ? 'secondary' : 'success'}>
                            {company.isActive === false ? 'Inactive' : 'Active'}
                          </Badge>
                        </div>
                        <p className="text-slate-500">
                          {company.code} · {company._count?.legalEntities ?? 0} legal entities · {company._count?.branches ?? 0} branches · {company._count?.memberships ?? 0} members
                        </p>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px] gap-1"
                            onClick={() => setEditing({ resource: 'companies', id: company.id, code: company.code, name: company.name })}
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={saving === company.id}
                            className="h-6 px-2 text-[11px]"
                            onClick={() => void toggleCompanyStatus(company)}
                          >
                            {company.isActive === false ? 'Activate' : 'Deactivate'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}

                {key !== 'companies' &&
                  items?.map((item) => {
                    const isEditing = editing?.resource === key && editing.id === item.id;
                    if (isEditing && editing) {
                      return (
                        <form key={item.id} onSubmit={saveEdit} className="rounded-md border border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20 p-2 space-y-2 text-xs">
                          <div className="grid grid-cols-[0.7fr_1.3fr] gap-2">
                            <input
                              value={editing.code}
                              onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                              required
                              maxLength={40}
                              className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs"
                            />
                            <input
                              value={editing.name}
                              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                              required
                              maxLength={200}
                              className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                            />
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <Button type="button" size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setEditing(null)}>
                              <X className="h-3 w-3" />
                            </Button>
                            <Button type="submit" size="sm" disabled={saving === item.id} className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white">
                              Save
                            </Button>
                          </div>
                        </form>
                      );
                    }
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950/60">
                        <div className="min-w-0">
                          <span className="block truncate font-medium">{item.name}</span>
                          <span className="font-mono text-[11px] text-slate-500">{item.code}</span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Edit ${item.name}`}
                            className="h-7 w-7 p-0"
                            onClick={() => setEditing({ resource: key, id: item.id, code: item.code, name: item.name })}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete ${item.name}`}
                            disabled={saving === item.id}
                            className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50"
                            onClick={() => void deleteUnit(key as 'legal-entities' | 'branches', item)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}

                {items?.length === 0 && <p className="py-3 text-center text-xs text-slate-500">No records yet.</p>}
                {items === null && !loading && <p className="mt-3 text-xs text-slate-500">Records could not be loaded.</p>}
                {loading && items === null && <div className="mt-3 h-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800" aria-label="Loading records" />}
              </div>

              <form className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800" onSubmit={(event) => void createUnit(event, key)}>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Add {resource.singular.toLowerCase()}
                </p>
                <div className="grid grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] gap-2">
                  <label className="sr-only" htmlFor={`${key}-code`}>Code</label>
                  <input
                    id={`${key}-code`}
                    name="code"
                    required
                    maxLength={40}
                    placeholder="Code"
                    className="h-9 min-w-0 rounded-md border border-slate-300 bg-transparent px-2 text-xs font-mono uppercase outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-slate-700"
                  />
                  <label className="sr-only" htmlFor={`${key}-name`}>Name</label>
                  <input
                    id={`${key}-name`}
                    name="name"
                    required
                    maxLength={200}
                    placeholder="Name"
                    className="h-9 min-w-0 rounded-md border border-slate-300 bg-transparent px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-slate-700"
                  />
                </div>
                <Button type="submit" size="sm" className="w-full gap-2 text-xs" disabled={saving !== null || loading}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {saving === key ? 'Saving…' : `Create ${resource.singular.toLowerCase()}`}
                </Button>
              </form>
            </section>
          );
        })}
      </div>
    </main>
  );
}
