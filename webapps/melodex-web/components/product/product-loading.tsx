export function ProductLoading() {
  return (
    <div role="status" aria-label="Loading your workspace" className="space-y-6">
      <span className="sr-only">Loading your workspace…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="space-y-3"><div className="mdx-skeleton h-3 w-28" /><div className="mdx-skeleton h-9 w-2/3 max-w-80" /><div className="mdx-skeleton h-4 w-3/4 max-w-lg" /></div>
        <div className="rounded-2xl bg-mdx-surface p-6 ring-1 ring-mdx-hairline"><div className="mdx-skeleton mb-4 h-5 w-40" /><div className="mdx-skeleton h-16 w-full" /></div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="space-y-4 rounded-2xl bg-mdx-surface p-5 ring-1 ring-mdx-hairline"><div className="mdx-skeleton h-3 w-20" /><div className="mdx-skeleton h-8 w-24" /><div className="mdx-skeleton h-3 w-full" /></div>)}</div>
        <div className="space-y-5 rounded-2xl bg-mdx-surface p-6 ring-1 ring-mdx-hairline">{[0, 1, 2].map((i) => <div key={i} className="mdx-skeleton h-12 w-full" />)}</div>
      </div>
    </div>
  );
}
