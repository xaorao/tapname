/**
 * The header that makes a browser save a file under its own name. Header values can carry only Latin-1, so a name in
 * Japanese, Hindi or with an emoji goes in the standard encoded form, with a plain-letters copy for old browsers.
 */
export function attachment(name: string): string {
  const clean = name.replace(/[\r\n"\\/]/g, "").trim() || "download";
  const plain = clean.normalize("NFKD").replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}
