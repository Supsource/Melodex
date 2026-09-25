const localOrigin = process.argv[2] ?? "http://127.0.0.1:3000";
const productionOrigin = "https://www.melodexstudio.com";

function attrs(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/([:\w-]+)=(?:"([^"]*)"|'([^']*)')/g)].map(
      ([, key, doubleQuoted, singleQuoted]) => [
        key.toLowerCase(),
        doubleQuoted ?? singleQuoted ?? "",
      ]
    )
  );
}

function decodeHtml(value) {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

const sitemapResponse = await fetch(`${localOrigin}/sitemap.xml`);
if (!sitemapResponse.ok) {
  throw new Error(`Sitemap returned ${sitemapResponse.status}`);
}

const sitemapXml = await sitemapResponse.text();
const sitemapUrls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  ([, url]) => url
);
const errors = [];
const records = [];
const internalLinks = new Set();

for (const sitemapUrl of sitemapUrls) {
  const expectedUrl = new URL(sitemapUrl);
  const path = `${expectedUrl.pathname}${expectedUrl.search}`;
  const response = await fetch(`${localOrigin}${path}`, { redirect: "manual" });
  if (response.status !== 200) {
    errors.push(`${path}: returned ${response.status}`);
    continue;
  }

  const html = await response.text();
  const titleMatches = [...html.matchAll(/<title>([\s\S]*?)<\/title>/gi)];
  const h1Matches = [...html.matchAll(/<h1\b[^>]*>/gi)];
  const metaTags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => attrs(tag));
  const linkTags = [...html.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => attrs(tag));
  const descriptionTags = metaTags.filter((tag) => tag.name === "description");
  const robots = metaTags.find((tag) => tag.name === "robots")?.content ?? "";
  const socialFields = [
    ["property", "og:title"],
    ["property", "og:description"],
    ["property", "og:image"],
    ["name", "twitter:card"],
    ["name", "twitter:title"],
    ["name", "twitter:description"],
    ["name", "twitter:image"],
  ];
  const canonicalTags = linkTags.filter((tag) => tag.rel === "canonical");
  const jsonLdBlocks = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];

  if (titleMatches.length !== 1) errors.push(`${path}: expected 1 title, found ${titleMatches.length}`);
  if (descriptionTags.length !== 1) errors.push(`${path}: expected 1 meta description, found ${descriptionTags.length}`);
  if (canonicalTags.length !== 1) errors.push(`${path}: expected 1 canonical, found ${canonicalTags.length}`);
  if (h1Matches.length !== 1) errors.push(`${path}: expected 1 H1, found ${h1Matches.length}`);
  if (/noindex/i.test(robots)) errors.push(`${path}: sitemap URL is noindex`);
  for (const [attribute, value] of socialFields) {
    if (!metaTags.some((tag) => tag[attribute] === value && tag.content)) {
      errors.push(`${path}: missing ${value}`);
    }
  }

  const canonical = canonicalTags[0]?.href;
  const expectedCanonical =
    expectedUrl.pathname === "/"
      ? productionOrigin
      : `${productionOrigin}${expectedUrl.pathname}`;
  if (canonical !== expectedCanonical) {
    errors.push(`${path}: canonical ${canonical ?? "missing"} != ${expectedCanonical}`);
  }

  for (const [, rawJson] of jsonLdBlocks) {
    try {
      JSON.parse(decodeHtml(rawJson));
    } catch (error) {
      errors.push(`${path}: invalid JSON-LD (${error.message})`);
    }
  }

  for (const [, rawHref] of html.matchAll(/<a\b[^>]*href="([^"]+)"/gi)) {
    const href = decodeHtml(rawHref);
    if (!href.startsWith("/")) continue;
    const linked = new URL(href, productionOrigin);
    if (
      linked.pathname.startsWith("/_next/") ||
      linked.pathname.startsWith("/api/") ||
      linked.pathname.startsWith("/app") ||
      linked.pathname === "/login"
    ) {
      continue;
    }
    internalLinks.add(linked.pathname);
  }

  records.push({
    path,
    title: decodeHtml(titleMatches[0]?.[1] ?? ""),
    description: decodeHtml(descriptionTags[0]?.content ?? ""),
  });
}

for (const field of ["title", "description"]) {
  const grouped = Map.groupBy(records, (record) => record[field]);
  for (const [value, matches] of grouped) {
    if (value && matches.length > 1) {
      errors.push(`Duplicate ${field}: ${matches.map((item) => item.path).join(", ")}`);
    }
  }
}

for (const path of internalLinks) {
  const response = await fetch(`${localOrigin}${path}`, { redirect: "manual" });
  if (![200, 301, 302, 307, 308].includes(response.status)) {
    errors.push(`Internal link ${path}: returned ${response.status}`);
  }
}

const privateRoutesInSitemap = sitemapUrls.filter((url) =>
  /\/(?:app|api|auth|login)(?:\/|$)/.test(new URL(url).pathname)
);
if (privateRoutesInSitemap.length > 0) {
  errors.push(`Private routes in sitemap: ${privateRoutesInSitemap.join(", ")}`);
}

const loginResponse = await fetch(`${localOrigin}/login`);
const loginHtml = await loginResponse.text();
const loginMeta = [...loginHtml.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => attrs(tag));
const loginLinks = [...loginHtml.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => attrs(tag));
if (!/noindex/i.test(loginMeta.find((tag) => tag.name === "robots")?.content ?? "")) {
  errors.push("/login: expected noindex");
}
if (loginLinks.some((tag) => tag.rel === "canonical")) {
  errors.push("/login: should not emit a canonical URL");
}

for (const path of ["/blog/not-a-real-post", "/compare/not-a-real-tool", "/product/not-a-real-feature"]) {
  const response = await fetch(`${localOrigin}${path}`, { redirect: "manual" });
  if (response.status !== 404) errors.push(`${path}: expected 404, returned ${response.status}`);
}

const robotsResponse = await fetch(`${localOrigin}/robots.txt`);
const robotsText = await robotsResponse.text();
for (const directive of ["Disallow: /app/", "Disallow: /api/", "Disallow: /auth/", `Sitemap: ${productionOrigin}/sitemap.xml`]) {
  if (!robotsText.includes(directive)) errors.push(`/robots.txt: missing ${directive}`);
}

console.log(
  JSON.stringify(
    {
      checkedPages: records.length,
      checkedInternalLinks: internalLinks.size,
      titles: records.map(({ path, title }) => ({ path, title })),
      errors,
    },
    null,
    2
  )
);

if (errors.length > 0) process.exitCode = 1;
