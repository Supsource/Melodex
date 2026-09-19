import { existsSync, mkdirSync, symlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const playgroundRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(playgroundRoot, "../..");

/** Packages imported by ../../src that Turbopack resolves from the repo root on Vercel. */
const PACKAGES = ["zod"];

export function linkMonorepoPackages(
  appRoot = playgroundRoot,
  monorepoRoot = repoRoot,
  names = PACKAGES
) {
  const linked = [];
  const destRoot = path.join(monorepoRoot, "node_modules");
  for (const name of names) {
    const source = path.join(appRoot, "node_modules", name);
    const dest = path.join(destRoot, name);
    if (!existsSync(source) || existsSync(dest)) continue;
    mkdirSync(destRoot, { recursive: true });
    symlinkSync(path.relative(destRoot, source), dest);
    linked.push(name);
  }
  return linked;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const linked = linkMonorepoPackages();
  if (linked.length > 0) {
    console.info(`[melodex-playground] Linked ${linked.join(", ")} into repo node_modules for Turbopack`);
  }
}
