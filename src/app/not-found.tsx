import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-24">
      <div className="panel w-full max-w-lg rounded-2xl p-8 text-center sm:p-10">
        <p className="hud-label">Telemetry · 404</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-100 sm:text-4xl">
          Off the star chart
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-slate-300">
          No celestial body orbits these coordinates. The signal you followed may have drifted or
          never existed.
        </p>
        <div className="mt-8 flex justify-center">
          <Link
            href="/"
            className="panel-hover inline-flex items-center rounded-full border border-nova/40 bg-nova/10 px-6 py-2.5 font-mono text-xs uppercase tracking-[0.18em] text-nova"
          >
            Return to Sol
          </Link>
        </div>
      </div>
    </div>
  );
}
