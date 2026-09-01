"use client";

import { redirect, usePathname } from "next/navigation";
import { useEffect } from "react";

export function AdminRedirect() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/admin") {
      redirect("/admin/dashboard");
    }
  }, [pathname]);

  return null;
}
