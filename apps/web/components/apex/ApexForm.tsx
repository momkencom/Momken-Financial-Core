'use client';

import React from 'react';
import { Button } from '@/components/ui/button';
import { HelpCircle } from 'lucide-react';

export interface ApexFormRegionProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  collapsible?: boolean;
  className?: string;
  actions?: React.ReactNode;
}

export function ApexFormRegion({
  title,
  subtitle,
  children,
  className = '',
  actions,
}: ApexFormRegionProps) {
  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/50">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        {actions && <div>{actions}</div>}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export interface ApexFormFieldProps {
  label: string;
  name?: string;
  required?: boolean;
  helpText?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}

export function ApexFormField({
  label,
  required,
  helpText,
  error,
  children,
  className = '',
}: ApexFormFieldProps) {
  return (
    <div className={`flex flex-col space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1 select-none">
          <span>{label}</span>
          {required && <span className="text-rose-500 font-bold">*</span>}
          {helpText && (
            <span title={helpText} className="text-slate-400 hover:text-slate-600 cursor-help">
              <HelpCircle className="h-3 w-3" />
            </span>
          )}
        </label>
      </div>
      <div>{children}</div>
      {error && <span className="text-[11px] text-rose-500 font-medium">{error}</span>}
    </div>
  );
}

export interface ApexFormActionsProps {
  onCancel?: () => void;
  onSubmit?: (e: React.FormEvent) => void;
  onDelete?: () => void;
  isSubmitting?: boolean;
  submitLabel?: string;
  cancelLabel?: string;
  deleteLabel?: string;
  extra?: React.ReactNode;
}

export function ApexFormActions({
  onCancel,
  onSubmit,
  onDelete,
  isSubmitting = false,
  submitLabel = 'Apply Changes',
  cancelLabel = 'Cancel',
  deleteLabel = 'Delete',
  extra,
}: ApexFormActionsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-5 mt-5 border-t border-slate-200/80 dark:border-slate-800">
      <div>
        {onDelete && (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={onDelete}
            disabled={isSubmitting}
            className="text-xs"
          >
            {deleteLabel}
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2">
        {extra}
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={isSubmitting}
            className="text-xs"
          >
            {cancelLabel}
          </Button>
        )}
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={onSubmit as any}
          disabled={isSubmitting}
          className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
        >
          {isSubmitting ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </div>
  );
}
