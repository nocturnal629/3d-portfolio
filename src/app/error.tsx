'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[app] unhandled error:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-24">
      <div className="panel w-full max-w-lg rounded-2xl p-8 text-center sm:p-10">
        <p className="hud-label text-relay">Hull breach · Runtime error</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-100 sm:text-4xl">
          Navigation offline
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-slate-300">
          An unexpected fault interrupted this view. You can retry the sector or return to Sol.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="panel-hover inline-flex items-center rounded-full border border-nova/40 bg-nova/10 px-6 py-2.5 font-mono text-xs uppercase tracking-[0.18em] text-nova"
          >
            Retry
          </button>
          <Link
            href="/"
            className="panel-hover inline-flex items-center rounded-full border border-white/15 px-6 py-2.5 font-mono text-xs uppercase tracking-[0.18em] text-slate-300 hover:text-slate-100"
          >
            Return to Sol
          </Link>
        </div>
      </div>
    </div>
  );
}
