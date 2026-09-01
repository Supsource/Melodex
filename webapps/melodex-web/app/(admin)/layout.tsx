import { redirect } from "next/navigation";

import { AdminNavbar } from "@/components/admin";
import { AdminRedirect } from "@/components/admin/admin-redirect";
import { createClient } from "@/lib/supabase/server";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/admin");
  }

  const displayName =
    user.user_metadata?.full_name ??
    user.user_metadata?.name ??
    user.email?.split("@")[0] ??
    "Admin";

  return (
    <div className="relative min-h-svh bg-mdx-bg">
      {/* Subtle dot grid background */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, var(--mdx-border) 1px, transparent 0)",
          backgroundSize: "28px 28px",
        }}
      />
      {/* Warm top glow */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 50% at 50% -10%, color-mix(in srgb, #b3402e 6%, transparent), transparent 60%)",
        }}
      />

      <div className="relative flex min-h-svh flex-col">
        <AdminRedirect />
        <AdminNavbar
          user={{
            name: displayName,
            email: user.email,
            avatar:
              user.user_metadata?.avatar_url ??
              user.user_metadata?.picture,
          }}
        />
        <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
          {children}
        </div>
      </div>
    </div>
  );
}
