import { PageTitle } from "@/components/admin/blocks";

export default async function HealthPage() {
  const base = process.env.MELODEX_API_URL?.trim().replace(/\/+$/, "") ?? "";
  const check = base ? await ping(`${base}/health`) : null;

  return (
    <>
      <PageTitle title="System health" description="Checked when this page loads. Services without a configured URL are not marked healthy or down." />
      {!base ? (
        <p className="text-sm text-mdx-fg-muted">MELODEX_API_URL is not set, so the control plane was not checked.</p>
      ) : (
        <div className="rounded-md border border-mdx-border px-3 py-3 text-sm">
          <p className="font-medium">Control plane</p>
          <p className="mt-1 text-mdx-fg-muted">
            {check?.ok ? "Responded" : "Did not respond"} · {check?.status || "no status"} · {check?.ms} ms
          </p>
          <p className="mt-1 font-mono text-xs text-mdx-fg-subtle">{base}/health</p>
        </div>
      )}
      <p className="mt-4 text-sm text-mdx-fg-muted">Tansen, stem separation, and transcription health are not polled from here.</p>
    </>
  );
}

async function ping(url: string): Promise<{ ok: boolean; status: number; ms: number }> {
  const started = Date.now();
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    return { ok: response.ok, status: response.status, ms: Date.now() - started };
  } catch {
    return { ok: false, status: 0, ms: Date.now() - started };
  }
}
