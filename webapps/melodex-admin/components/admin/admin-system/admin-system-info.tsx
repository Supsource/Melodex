import { ProductPanel } from "@/components/ui/page-chrome";

export function AdminSystemInfo() {
  return (
    <ProductPanel>
      <h2 className="mb-4 text-base font-medium text-mdx-fg">System info</h2>
      <dl className="space-y-3">
        <div className="flex items-center justify-between">
          <dt className="text-sm text-mdx-fg-muted">Web app</dt>
          <dd className="font-mono text-sm text-mdx-fg">melodex-admin</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-sm text-mdx-fg-muted">Framework</dt>
          <dd className="font-mono text-sm text-mdx-fg">Next.js 16</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-sm text-mdx-fg-muted">Desktop app</dt>
          <dd className="font-mono text-sm text-mdx-fg">Electron 41</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-sm text-mdx-fg-muted">Auth provider</dt>
          <dd className="text-sm text-mdx-fg">Supabase</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-sm text-mdx-fg-muted">AI model</dt>
          <dd className="text-sm text-mdx-fg">Tansen (HuggingFace)</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-sm text-mdx-fg-muted">Compute</dt>
          <dd className="text-sm text-mdx-fg">Render.com</dd>
        </div>
      </dl>
    </ProductPanel>
  );
}
