import { redirect } from "next/navigation";

import { ProductSidebar } from "@/components/product";
import { createClient } from "@/lib/supabase/server";

export default async function ProductLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/app");
  }

  return (
    <div className="flex min-h-svh">
      <ProductSidebar />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
