'use client';

import React from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useI18n } from './I18nProvider';

export interface MonthlyTrendPoint {
  month: string;
  label: string;
  revenueMinor: number;
  expenseMinor: number;
  netIncomeMinor: number;
}

interface RevenueExpenseChartProps {
  months: MonthlyTrendPoint[];
  currencyCode: string;
  decimalPlaces: number;
  year: number;
  onYearChange: (year: number) => void;
  loading?: boolean;
}

export function RevenueExpenseChart({
  months,
  currencyCode,
  decimalPlaces,
  year,
  onYearChange,
  loading = false,
}: RevenueExpenseChartProps) {
  const { t } = useI18n();
  const factor = 10 ** decimalPlaces;
  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear, currentYear + 1];

  const chartData = months.map((m) => ({
    label: m.label,
    revenue: Number((m.revenueMinor / factor).toFixed(decimalPlaces)),
    expense: Number((m.expenseMinor / factor).toFixed(decimalPlaces)),
    netIncome: Number((m.netIncomeMinor / factor).toFixed(decimalPlaces)),
  }));

  const hasData = chartData.some((d) => d.revenue !== 0 || d.expense !== 0);

  return (
    <section
      aria-labelledby="trend-chart-title"
      className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="trend-chart-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.revenueExpenseTrend}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{t.revenueExpenseTrendSubtitle}</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-500">
          <span>{t.fiscalYearLabel}</span>
          <select
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="h-8 rounded-md border border-slate-200 bg-background px-2.5 text-xs font-mono dark:border-slate-700"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                FY {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? (
        <div className="h-[260px] animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
      ) : !hasData ? (
        <div className="flex h-[220px] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
          <BarChart3 className="h-7 w-7 text-slate-300 dark:text-slate-700" aria-hidden="true" />
          <span>{t.noTrendData}</span>
        </div>
      ) : (
        <div className="h-[270px] w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                width={58}
                tickFormatter={(value: number) =>
                  Math.abs(value) >= 1000 ? `${(value / 1000).toFixed(0)}k` : String(value)
                }
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#f8fafc',
                }}
                formatter={(value: unknown, name: unknown) => [
                  `${currencyCode} ${Number(value ?? 0).toLocaleString('en-US', {
                    minimumFractionDigits: decimalPlaces,
                    maximumFractionDigits: decimalPlaces,
                  })}`,
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="revenue" name={t.totalRevenue} fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="expense" name={t.totalExpenses} fill="#e11d48" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Line
                type="monotone"
                dataKey="netIncome"
                name={t.netIncome}
                stroke="#0284c7"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
