"use client";

import dynamic from "next/dynamic";

const PlaygroundApp = dynamic(
  () => import("@/components/playground-app").then((module) => module.PlaygroundApp),
  { ssr: false }
);

export function PlaygroundHome() {
  return <PlaygroundApp />;
}
