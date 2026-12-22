'use client';

import React from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="bg-slate-950 text-slate-100 flex items-center justify-center min-h-screen p-6 font-sans">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center mx-auto text-xl font-bold">
            !
          </div>
          <h2 className="text-xl font-bold tracking-tight">Critical Application Fault</h2>
          <p className="text-sm text-slate-400 font-mono bg-slate-950 p-3 rounded text-left overflow-x-auto">
            {error.message || 'System runtime exception encountered.'}
          </p>
          <button
            onClick={() => reset()}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-medium py-2 px-4 rounded-lg transition-colors"
          >
            Reload Application Core
          </button>
        </div>
      </body>
    </html>
  );
}
