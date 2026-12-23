'use client';

import React, { useEffect, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { JOURNAL_SHORTCUTS, JournalShortcutDefinition } from '@/lib/journal-shortcuts';
import { useI18n } from './I18nProvider';

interface JournalShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORY_ORDER: Array<JournalShortcutDefinition['category']> = [
  'workbench',
  'rows',
  'navigation',
];

export function JournalShortcutsDialog({ open, onClose }: JournalShortcutsDialogProps) {
  const { t } = useI18n();
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      closeButtonRef.current?.focus();
    }
  }, [open]);

  if (!open) return null;

  const categoryTitle = (cat: JournalShortcutDefinition['category']) => {
    if (cat === 'workbench') return t.scCategoryWorkbench;
    if (cat === 'rows') return t.scCategoryRows;
    return t.scCategoryNavigation;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="journal-shortcuts-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900 overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Keyboard className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="journal-shortcuts-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                {t.scTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.scSubtitle}</p>
            </div>
          </div>
          <Button
            ref={closeButtonRef}
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label={t.close}
            className="h-7 w-7 p-0 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-5">
          {CATEGORY_ORDER.map((category) => {
            const items = JOURNAL_SHORTCUTS.filter((s) => s.category === category);
            return (
              <section key={category} className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {categoryTitle(category)}
                </h3>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-4 px-3 py-2 text-xs"
                    >
                      <span className="text-slate-700 dark:text-slate-300">{t[item.labelKey]}</span>
                      <kbd
                        dir="ltr"
                        className="shrink-0 rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 shadow-2xs dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {item.keys}
                      </kbd>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="flex items-center justify-end border-t border-slate-100 bg-slate-50/50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/50">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">
            {t.close}
            <kbd
              dir="ltr"
              className="ms-1.5 rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] leading-none text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
            >
              Esc
            </kbd>
          </Button>
        </div>
      </div>
    </div>
  );
}
