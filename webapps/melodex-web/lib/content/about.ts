import { linkifyPlainText, readPublicText } from "./read-public-text";

export type AboutPageContent = {
  title: string;
  subtitle: string;
  description: string;
  body: string;
};

const PART_HEADING = /^(Preface:|Part [A-Za-z]+:|Conclusion:)/i;

function isSubheading(line: string, nextLine: string): boolean {
  if (PART_HEADING.test(line)) return false;
  if (line.length > 90 || nextLine.length < 110) return false;
  return /[.?:]$/.test(line);
}

export function getAboutPage(): AboutPageContent {
  const raw = readPublicText("about", "aboutMelodex.txt");
  const lines = raw.split("\n");
  const title = lines[0]?.trim() || "About";
  const subtitle = lines[1]?.trim() || "";
  const rest = lines.slice(2);

  const markdown: string[] = [];

  for (let index = 0; index < rest.length; index += 1) {
    const line = rest[index].trim();
    const next = rest[index + 1]?.trim() ?? "";

    if (!line) {
      markdown.push("");
      continue;
    }

    if (PART_HEADING.test(line)) {
      markdown.push(`## ${line}`);
      continue;
    }

    if (isSubheading(line, next)) {
      markdown.push(`### ${line}`);
      continue;
    }

    markdown.push(line);
  }

  const body = linkifyPlainText(markdown.join("\n").trim());
  const description =
    rest.find((line) => line.trim().length > 80)?.trim() ?? subtitle;

  return { title, subtitle, description, body };
}
