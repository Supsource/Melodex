import fs from "fs";
import path from "path";

export function readPublicText(...segments: string[]): string {
  const filePath = path.join(process.cwd(), "public", ...segments);

  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing public content file: ${segments.join("/")}`);
  }

  return fs.readFileSync(filePath, "utf-8").replace(/\r\n/g, "\n").trim();
}

export function linkifyPlainText(text: string): string {
  return text
    .replace(
      /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi,
      "[$1](mailto:$1)"
    )
    .replace(
      /(?<!]\()(https?:\/\/[^\s)]+)/g,
      "[$1]($1)"
    );
}
