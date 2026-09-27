"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { RouteProgress } from "./route-progress";

function NavigationFeedback() {
  const { pending } = useLinkStatus();
  return pending ? <RouteProgress /> : null;
}

export default function AdminLink({
  children,
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <NavigationFeedback />
    </Link>
  );
}
