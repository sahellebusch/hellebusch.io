import type { ReplySource } from "@house/contract";

const numberedCitation = /\[\[?\d+\]?\]\((https?:\/\/[^\s)]+)\)/g;
const webCitation = /\s*\[web:\d+\]/gi;
const trailingUrls = /(?:^|\n)(?:https?:\/\/[^\s)]+\s*)+$/g;

export function presentReply(
  text: string,
  sources: readonly ReplySource[] = [],
) {
  const found: ReplySource[] = [];
  const add = (url: string, title?: string) => {
    if (!url || found.some((source) => source.url === url)) return;
    found.push(title ? { url, title } : { url });
  };
  for (const source of sources) add(source.url, source.title);
  for (const match of text.matchAll(numberedCitation)) add(match[1]!);
  for (const match of text.matchAll(/https?:\/\/[^\s)]+/g)) add(match[0]!);

  const markdown = text
    .replace(numberedCitation, "")
    .replace(webCitation, "")
    .replace(trailingUrls, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  return { markdown, sources: found };
}

export function sourceLabel(source: ReplySource) {
  if (source.title && !/^https?:\/\//i.test(source.title)) return source.title;
  try {
    return new URL(source.url).hostname.replace(/^www\./, "");
  } catch {
    return source.url;
  }
}
