import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AdminShell } from "@/components/admin/admin-sidebar";
import {
  ADMIN_COOKIE,
  adminConfig,
  verifySessionValue,
} from "@/lib/auth/session";

export default async function ShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!(await verifySessionValue(token))) {
    redirect("/login?next=/dashboard");
  }

  return (
    <AdminShell email={adminConfig()?.email ?? "Admin"}>{children}</AdminShell>
  );
}
