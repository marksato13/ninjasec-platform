import type { ReactNode } from "react";

const INLINE = /<!--[^]*?-->|<\/?[a-zA-Z](?:[^<>"']|"[^"]*"|'[^']*')*>|<![a-zA-Z][^<>]*>|`([^`]+)`|(!)?\[([^\[\]]+)\]\(((?:[^\s()]|\([^\s()]*\))*)\)|\*\*([^*]+)\*\*|(?<!\*)\*([^*]+)\*(?!\*)/g;
const HEADINGS = ["h1", "h2", "h3"] as const;
const HEADING = /^(#{1,3})[ \t]+(.+)$/;
const FENCE = /^```[^`]*$/;
const FENCE_END = /^```[ \t]*$/;
const QUOTE = /^>[ \t]?(.*)$/;
const LIST_ITEM = /^(?:[-*]|(\d{1,9})\.)[ \t]+(.+)$/;

function safeUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let end = 0;

  for (const match of text.matchAll(INLINE)) {
    const { index } = match;
    const [raw, code, image, label, destination, bold, italic] = match;
    if (index > end) nodes.push(text.slice(end, index));
    end = index + raw.length;

    if (code) {
      nodes.push(<code key={index} translate="no">{code}</code>);
    } else if (bold) {
      nodes.push(<strong key={index}>{bold}</strong>);
    } else if (italic) {
      nodes.push(<em key={index}>{italic}</em>);
    } else if (label && !image) {
      const url = safeUrl(destination);
      nodes.push(url ? (
        <a key={index} href={url.href} target="_blank" rel="noopener noreferrer">{label}</a>
      ) : raw);
    } else {
      nodes.push(raw);
    }
  }

  if (end < text.length) nodes.push(text.slice(end));
  return nodes;
}

export function MarkdownSeguro({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r\n?|\n/);
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const start = i;
    const line = lines[i].trim();
    i++;
    if (!line) continue;

    const heading = line.match(HEADING);
    const item = line.match(LIST_ITEM);
    const quote = line.match(QUOTE);

    if (FENCE.test(line)) {
      while (i < lines.length && !FENCE_END.test(lines[i].trimStart())) i++;
      const code = lines.slice(start + 1, i).join("\n");
      if (i < lines.length) i++;
      blocks.push(
        <pre key={start} tabIndex={0} aria-label="Bloque de código">
          <code translate="no">{code}</code>
        </pre>,
      );
    } else if (heading) {
      const Heading = HEADINGS[heading[1].length - 1];
      blocks.push(<Heading key={start}>{renderInline(heading[2])}</Heading>);
    } else if (item) {
      const ordered = item[1] !== undefined;
      const items = [<li key={start}>{renderInline(item[2])}</li>];
      while (i < lines.length) {
        const next = lines[i].trim().match(LIST_ITEM);
        if (!next || (next[1] !== undefined) !== ordered) break;
        items.push(<li key={i}>{renderInline(next[2])}</li>);
        i++;
      }
      blocks.push(ordered ? <ol key={start} start={Number(item[1])}>{items}</ol> : <ul key={start}>{items}</ul>);
    } else if (quote) {
      const content = [quote[1]];
      while (i < lines.length) {
        const next = lines[i].trim().match(QUOTE);
        if (!next) break;
        content.push(next[1]);
        i++;
      }
      blocks.push(<blockquote key={start}>{renderInline(content.join("\n"))}</blockquote>);
    } else {
      const paragraph = [line];
      while (i < lines.length) {
        const next = lines[i].trim();
        if (!next || FENCE.test(next) || HEADING.test(next) || LIST_ITEM.test(next) || QUOTE.test(next)) break;
        paragraph.push(next);
        i++;
      }
      blocks.push(<p key={start}>{renderInline(paragraph.join("\n"))}</p>);
    }
  }

  return blocks.length ? <div className="doc-preview">{blocks}</div> : null;
}
