import { redirect } from "next/navigation";

import { PlaygroundHome } from "@/components/playground-home";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

export default async function HomePage() {
  if (!getSupabaseEnv()) {
    redirect("/login?next=/");
  }

  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      redirect("/login?next=/");
    }
  } catch {
    redirect("/login?next=/");
  }

  return <PlaygroundHome />;
}
