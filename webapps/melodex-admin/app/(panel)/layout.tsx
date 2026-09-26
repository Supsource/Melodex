import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { ADMIN_COOKIE, adminConfig, verifySessionValue } from "@/lib/auth/session";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!(await verifySessionValue(token))) {
    redirect("/login?next=/dashboard");
  }

  return (
    <div className="flex min-h-svh bg-mdx-bg text-mdx-fg">
      <AdminSidebar email={adminConfig()?.email ?? "Admin"} />
      <main className="min-w-0 flex-1 px-5 py-6 lg:px-8">{children}</main>
    </div>
  );
}
