#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const EXPECTED_VERSION = '1.0.0';

const IGNORE_PATTERNS = [
  /node_modules/,
  /\.git/,
  /dist/,
  /release/,
  /\.nuxt/,
  /coverage/,
  /\.next/,
  /electron\.vite\.config/,
  /vite\.config/,
  /tailwind\.config/,
  /\.eslintrc/,
  /\.prettierrc/
];

const FILES_TO_CHECK = [
  'package.json',
  'src/lib/version.ts',
  'src/common/types.ts'
];

function shouldIgnore(filePath) {
  return IGNORE_PATTERNS.some(pattern => pattern.test(filePath));
}

function checkFileForVersions(filePath, content) {
  const issues = [];
  
  const versionRegex = /["']version["']\s*:\s*["']([^"']+)["']|^export\s+const\s+APP_VERSION\s*=\s*["']([^"']+)["']|^export\s+const\s+PROJECT_VERSION\s*=\s*["']([^"']+)["']/g;
  
  let match;
  while ((match = versionRegex.exec(content)) !== null) {
    const foundVersion = match[1] || match[2] || match[3];
    if (foundVersion && foundVersion !== EXPECTED_VERSION && !foundVersion.startsWith('1.0') && !foundVersion.match(/^\d+\.\d+\.\d+$/)) {
      continue;
    }
    if (foundVersion && foundVersion !== EXPECTED_VERSION) {
      issues.push({
        file: filePath,
        line: content.substring(0, match.index).split('\n').length,
        found: foundVersion,
        expected: EXPECTED_VERSION
      });
    }
  }
  
  const hardcodedRegex = /version\s*:\s*['"]1\.0['"](?!\.)/g;
  while ((match = hardcodedRegex.exec(content)) !== null) {
    issues.push({
      file: filePath,
      line: content.substring(0, match.index).split('\n').length,
      found: '1.0',
      expected: EXPECTED_VERSION
    });
  }
  
  return issues;
}

function walkDir(dir, issues) {
  if (shouldIgnore(dir)) return;
  
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    
    if (shouldIgnore(fullPath)) continue;
    
    if (entry.isDirectory()) {
      walkDir(fullPath, issues);
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx|json)$/.test(entry.name)) {
      try {
        const content = fs.readFileSync(fullPath, 'utf8');
        const fileIssues = checkFileForVersions(fullPath, content);
        issues.push(...fileIssues);
      } catch (e) {
        // Skip files that can't be read
      }
    }
  }
}

const srcDir = path.join(__dirname, 'src');
const issues = [];

if (fs.existsSync(srcDir)) {
  walkDir(srcDir, issues);
}

const packageJsonPath = path.join(__dirname, 'package.json');
if (fs.existsSync(packageJsonPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    if (pkg.version !== EXPECTED_VERSION) {
      issues.push({
        file: 'package.json',
        line: 1,
        found: pkg.version,
        expected: EXPECTED_VERSION
      });
    }
  } catch (e) {
    // Skip
  }
}

console.log('=== Version Check ===');
console.log(`Expected: ${EXPECTED_VERSION}\n`);

if (issues.length > 0) {
  console.log('ISSUES FOUND:');
  for (const issue of issues) {
    console.log(`  ${issue.file}:${issue.line} - found "${issue.found}", expected "${issue.expected}"`);
  }
  console.log(`\n❌ FAILED: ${issues.length} version mismatch(es) found`);
  process.exit(1);
} else {
  console.log('✅ PASSED: All versions correctly set to 1.0.0');
  process.exit(0);
}