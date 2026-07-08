import { marked } from "marked";

marked.use({
  gfm: true,
  breaks: false
});

const blockedTags = new Set(["script", "iframe", "object", "embed", "style", "link", "meta"]);
const urlAttributes = new Set(["href", "src", "xlink:href"]);

function isUnsafeUrl(value: string): boolean {
  const normalizedValue = value.trim().toLowerCase().replace(/\s+/g, "");
  return normalizedValue.startsWith("javascript:") || normalizedValue.startsWith("data:text/html");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function token(className: string, value: string): string {
  return `<span class="${className}">${value}</span>`;
}

function highlightInlineMarkdown(line: string): string {
  const inlinePattern =
    /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|!?\[[^\]\n]+\]\([^)]+\))/g;
  let highlighted = "";
  let lastIndex = 0;

  for (const match of line.matchAll(inlinePattern)) {
    const value = match[0];
    const index = match.index ?? 0;
    highlighted += escapeHtml(line.slice(lastIndex, index));

    if (value.startsWith("`")) {
      highlighted += token("md-token-code", escapeHtml(value));
    } else if (value.startsWith("**") || value.startsWith("__")) {
      highlighted += token("md-token-strong", escapeHtml(value));
    } else if (value.startsWith("*") || value.startsWith("_")) {
      highlighted += token("md-token-emphasis", escapeHtml(value));
    } else {
      const link = value.match(/^(!?)\[([^\]]+)\]\(([^)]+)\)$/);
      if (link) {
        highlighted += `${escapeHtml(link[1])}[${token(
          "md-token-link-text",
          escapeHtml(link[2])
        )}](${token("md-token-link-target", escapeHtml(link[3]))})`;
      } else {
        highlighted += escapeHtml(value);
      }
    }

    lastIndex = index + value.length;
  }

  highlighted += escapeHtml(line.slice(lastIndex));
  return highlighted;
}

function highlightMarkdownLine(line: string): string {
  const heading = line.match(/^(#{1,6})(\s+)(.*)$/);
  if (heading) {
    return `${token("md-token-heading-marker", escapeHtml(heading[1]))}${escapeHtml(
      heading[2]
    )}${token("md-token-heading", highlightInlineMarkdown(heading[3]))}`;
  }

  const quote = line.match(/^(\s*>+\s?)(.*)$/);
  if (quote) {
    return `${token("md-token-quote-marker", escapeHtml(quote[1]))}${highlightInlineMarkdown(
      quote[2]
    )}`;
  }

  const list = line.match(/^(\s*)([-*+]|\d+\.)(\s+)(.*)$/);
  if (list) {
    return `${escapeHtml(list[1])}${token("md-token-list-marker", escapeHtml(list[2]))}${escapeHtml(
      list[3]
    )}${highlightInlineMarkdown(list[4])}`;
  }

  if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
    return token("md-token-hr", escapeHtml(line));
  }

  return highlightInlineMarkdown(line);
}

export function highlightMarkdownSource(markdown: string): string {
  let inFence = false;

  return markdown
    .split("\n")
    .map((line) => {
      const fence = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
      if (fence) {
        inFence = !inFence;
        return token("md-token-fence", escapeHtml(line));
      }

      if (inFence) {
        return token("md-token-codeblock", escapeHtml(line));
      }

      return highlightMarkdownLine(line);
    })
    .join("\n");
}

export function sanitizeHtml(html: string): string {
  const document = new DOMParser().parseFromString(html, "text/html");
  const elements = Array.from(document.body.querySelectorAll("*"));

  for (const element of elements) {
    if (blockedTags.has(element.tagName.toLowerCase())) {
      element.remove();
      continue;
    }

    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value;

      if (name.startsWith("on")) {
        element.removeAttribute(attribute.name);
        continue;
      }

      if (urlAttributes.has(name) && isUnsafeUrl(value)) {
        element.removeAttribute(attribute.name);
      }
    }

    if (element.tagName.toLowerCase() === "a") {
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noreferrer noopener");
    }
  }

  return document.body.innerHTML;
}

export function renderMarkdown(markdown: string): string {
  const rawHtml = marked.parse(markdown, { async: false }) as string;
  return sanitizeHtml(rawHtml);
}
