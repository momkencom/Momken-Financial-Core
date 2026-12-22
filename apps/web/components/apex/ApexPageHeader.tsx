'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface ApexPageHeaderProps {
  breadcrumbs?: BreadcrumbItem[];
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  kpis?: { label: string; value: string | number; change?: string }[];
}

export function ApexPageHeader({
  breadcrumbs,
  title,
  subtitle,
  actions,
  kpis,
}: ApexPageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 pb-6 border-b border-slate-200/80 dark:border-slate-800">
      {/* 1. Breadcrumbs */}
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={idx}>
                {crumb.href && !isLast ? (
                  <Link
                    href={crumb.href}
                    className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={isLast ? 'font-medium text-slate-800 dark:text-slate-200' : ''}>
                    {crumb.label}
                  </span>
                )}
                {!isLast && <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />}
              </React.Fragment>
            );
          })}
        </nav>
      )}

      {/* 2. Title & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          {subtitle && (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              {subtitle}
            </p>
          )}
        </div>

        {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
      </div>

      {/* 3. Optional inline KPIs */}
      {kpis && kpis.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          {kpis.map((kpi, idx) => (
            <div
              key={idx}
              className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60"
            >
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                {kpi.label}
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5 block">
                {kpi.value}
              </span>
              {kpi.change && (
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5 block">
                  {kpi.change}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
