/**
 * Reads a pasted list of links, one per line, into titles and addresses. A line may be just an address, or words
 * followed by an address ("My shop https://example.com"), with a dash, colon or bar between them if the writer likes.
 */
export type PastedLink = { title: string; url: string };

export function parseLinks(text: string, max = 20): { links: PastedLink[]; skipped: string[] } {
  const links: PastedLink[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/(https?:\/\/\S+)$/i) ?? line.match(/((?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?)$/i);
    let url: URL | null = null;
    try {
      url = m ? new URL(/^https?:\/\//i.test(m[1]) ? m[1] : `https://${m[1]}`) : null;
    } catch {
      url = null;
    }
    if (!m || !url || !/^https?:$/.test(url.protocol) || !url.hostname.includes(".") || url.toString().length > 300) {
      skipped.push(line.slice(0, 80));
      continue;
    }
    if (seen.has(url.toString())) continue;
    if (links.length >= max) {
      skipped.push(line.slice(0, 80));
      continue;
    }
    seen.add(url.toString());
    const words = line.slice(0, line.length - m[1].length).replace(/[\s\-–—:|,]+$/, "").trim();
    links.push({ title: (words || url.hostname.replace(/^www\./, "")).slice(0, 60), url: url.toString() });
  }
  return { links, skipped };
}
