import { linkifyPlainText, readPublicText } from "./read-public-text";

export type LegalPageContent = {
  kicker: string;
  title: string;
  effectiveDate: string | null;
  lede: string | null;
  description: string;
  body: string;
};

const NUMBERED_HEADING = /^(\d+[a-z]?)\.\s+(.+)$/i;
const ALL_CAPS_LABEL = /^[A-Z0-9][A-Z0-9 /&'’.,:-]{2,80}$/;

function titleCaseHeading(value: string): string {
  const small = new Set([
    "a",
    "an",
    "and",
    "as",
    "at",
    "by",
    "for",
    "in",
    "of",
    "on",
    "or",
    "the",
    "to",
    "with",
  ]);

  return value
    .toLowerCase()
    .split(/\s+/)
    .map((word, index) => {
      if (word.includes("@") || word.includes("://")) return word;
      if (index > 0 && small.has(word)) return word;
      if (/^(ai|gdpr|ccpa|us|eu|eea|uk|vat|gst|ip|api|json|tls|https|sccs|adr|usd)$/i.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function parseLegalFile(relativePath: [string, string]): LegalPageContent {
  const raw = readPublicText(...relativePath);
  const lines = raw.split("\n");
  const kicker = lines[0]?.trim() ?? "Melodex Studio";
  const title = titleCaseHeading(lines[1]?.trim() ?? relativePath[1]);

  let index = 2;
  while (index < lines.length && !lines[index].trim()) index += 1;

  let effectiveDate: string | null = null;
  const dateLine = lines[index]?.trim() ?? "";
  if (/^effective date:/i.test(dateLine)) {
    effectiveDate = dateLine.replace(/^effective date:\s*/i, "").trim();
    index += 1;
  }

  while (index < lines.length && !lines[index].trim()) index += 1;

  let lede: string | null = null;
  const maybeLede = lines[index]?.trim() ?? "";
  if (maybeLede && !NUMBERED_HEADING.test(maybeLede) && !/^\d/.test(maybeLede)) {
    lede = maybeLede;
    index += 1;
  }

  const markdown: string[] = [];

  for (; index < lines.length; index += 1) {
    const line = lines[index].trim();

    if (!line) {
      markdown.push("");
      continue;
    }

    const numbered = line.match(NUMBERED_HEADING);
    if (numbered) {
      const heading = `${numbered[1]}. ${titleCaseHeading(numbered[2])}`;
      markdown.push(numbered[1].length <= 2 ? `## ${heading}` : `### ${heading}`);
      continue;
    }

    if (line.startsWith("- ")) {
      markdown.push(`- ${line.slice(2)}`);
      continue;
    }

    if (ALL_CAPS_LABEL.test(line) && line.length < 80 && !line.includes(". ")) {
      markdown.push(`#### ${titleCaseHeading(line.replace(/:$/, ""))}`);
      continue;
    }

    if (/^[A-Za-z][A-Za-z0-9 /&'’()-]{2,50}:$/.test(line)) {
      markdown.push(`#### ${line.slice(0, -1)}`);
      continue;
    }

    const labeled = line.match(/^([A-Za-z][A-Za-z0-9 /&'-]{2,40}):\s+(.+)$/);
    if (labeled && labeled[2].length > 20) {
      markdown.push(`**${labeled[1]}.** ${labeled[2]}`);
      continue;
    }

    markdown.push(line);
  }

  const body = linkifyPlainText(markdown.join("\n").trim());

  return {
    kicker,
    title,
    effectiveDate,
    lede,
    description: lede ?? `${title} for Melodex Studio.`,
    body,
  };
}

export function getPrivacyPolicy(): LegalPageContent {
  return parseLegalFile(["policy", "Privacy Policy.txt"]);
}

export function getTermsOfService(): LegalPageContent {
  return parseLegalFile(["terms", "Terms of Service.txt"]);
}
