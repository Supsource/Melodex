import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const playgroundRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(playgroundRoot, "../..");

const ENTRY_FILES = [
  "lib/compose.ts",
  "lib/generate-turn.ts",
  "lib/interpret.ts",
  "lib/control-plane/meters.ts",
  "app/api/playground/generate/route.ts",
  "app/api/playground/interpret/route.ts",
  "app/api/playground/compose/route.ts",
];

const FORBIDDEN_PACKAGES = new Set([
  "tone",
  "electron",
  "ffmpeg-static",
  "fluent-ffmpeg",
  "@ffmpeg/ffmpeg",
]);

const FORBIDDEN_PATHS = [
  /[/\\]src[/\\]renderer([/\\]|$)/,
  /[/\\]src[/\\]main([/\\]|$)/,
  /[/\\]electron([/\\]|$)/,
  /[/\\]native([/\\]|$)/,
  /mixBrain/,
  /neuralRender/,
  /synthPresetPack/,
  /audioEngine/,
  /generationService/,
  /midiGenerator/,
  /projectComposer/,
  /composeScore/,
  /[/\\]aiPlan\.ts$/,
  /core-music[/\\]index\.ts$/,
  /ffmpeg/i,
];

function resolveImport(fromFile: string, specifier: string): string | null {
  if (specifier.startsWith("@/")) {
    specifier = path.join(playgroundRoot, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    specifier = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null;
  }

  const candidates = [
    specifier,
    `${specifier}.ts`,
    `${specifier}.tsx`,
    `${specifier}.js`,
    path.join(specifier, "index.ts"),
    path.join(specifier, "index.tsx"),
  ];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

function isTypeOnlyImport(node: ts.Node): boolean {
  if (ts.isImportDeclaration(node)) {
    return node.importClause?.isTypeOnly === true;
  }
  if (ts.isExportDeclaration(node)) {
    return node.isTypeOnly === true;
  }
  return false;
}

function collectedSpecifiers(source: ts.SourceFile, node: ts.Node): string[] {
  const specifiers: string[] = [];
  if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
    if (isTypeOnlyImport(node)) {
      return [];
    }
    specifiers.push(node.moduleSpecifier.text);
  }
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const arg = node.arguments[0];
    if (arg && ts.isStringLiteral(arg)) {
      specifiers.push(arg.text);
    }
  }
  ts.forEachChild(node, (child) => {
    specifiers.push(...collectedSpecifiers(source, child));
  });
  return specifiers;
}

export function collectServerGenerationGraph(): { files: string[]; violations: string[] } {
  const files = new Set<string>();
  const violations: string[] = [];
  const queue = ENTRY_FILES.map((relative) => path.join(playgroundRoot, relative));

  while (queue.length > 0) {
    const file = queue.pop();
    if (!file || files.has(file)) continue;
    files.add(file);

    const posix = file.replaceAll("\\", "/");
    for (const pattern of FORBIDDEN_PATHS) {
      if (pattern.test(posix)) {
        violations.push(`Forbidden file in generation graph: ${path.relative(repoRoot, file)}`);
      }
    }

    const text = readFileSync(file, "utf8");
    const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    const specifiers = collectedSpecifiers(source, source);

    for (const specifier of specifiers) {
      const pkg = specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0];
      if (FORBIDDEN_PACKAGES.has(pkg) || FORBIDDEN_PACKAGES.has(specifier)) {
        violations.push(`Forbidden package "${specifier}" imported by ${path.relative(repoRoot, file)}`);
        continue;
      }
      const resolved = resolveImport(file, specifier);
      if (resolved && !files.has(resolved)) {
        queue.push(resolved);
      }
    }
  }

  return { files: [...files], violations };
}

export function inspectNextServerApiGraph(serverDir = path.join(playgroundRoot, ".next/server/app/api/playground")): string[] {
  if (!existsSync(serverDir)) {
    return [];
  }
  const hits: string[] = [];
  const needles = [
    "node_modules/tone",
    'from "tone"',
    "from 'tone'",
    "mixBrain",
    "synthPresetPack",
    "neuralRender",
    "audioEngine",
    "generationService",
    "projectComposer",
    "midiGenerator",
    "from 'electron'",
    'from "electron"',
  ];

  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(js|json|js\.map)$/.test(entry)) continue;
      const text = readFileSync(full, "utf8");
      for (const needle of needles) {
        if (text.includes(needle)) {
          hits.push(`${path.relative(playgroundRoot, full)} contains ${needle}`);
        }
      }
    }
  };
  walk(serverDir);
  return hits;
}
