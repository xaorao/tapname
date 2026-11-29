/** Rules for a page's handle. Same alphabet as `.qie` names: lower-case letters, digits and hyphens. */
export const HANDLE_MIN = 3;
export const HANDLE_MAX = 24;

const RESERVED = new Set([
  "api", "app", "admin", "about", "account", "login", "logout", "signin", "signup", "claim", "start", "new",
  "pay", "send", "request", "receipt", "receipts", "r", "c", "p", "u", "me", "home", "dashboard", "money",
  "settings", "keys", "wall", "help", "support", "docs", "terms", "privacy", "limits", "status", "static",
  "assets", "public", "favicon", "robots", "sitemap", "tapname", "qie", "www", "mail", "null", "undefined",
  "g", "q", "groups", "developers", "developer", "checkout", "sdk", "v1", "discover", "explore", "embed", "widget", "builder", "edit", "share", "blog", "press", "security",
]);

export function normaliseHandle(input: string): string {
  return input.trim().toLowerCase().replace(/\.qie$/, "");
}

/** Returns a plain-language reason the handle cannot be used, or null if it is fine. */
export function handleProblem(handle: string): string | null {
  if (handle.length < HANDLE_MIN) return `Use at least ${HANDLE_MIN} characters.`;
  if (handle.length > HANDLE_MAX) return `Use ${HANDLE_MAX} characters or fewer.`;
  if (!/^[a-z0-9-]+$/.test(handle)) return "Use only small letters, numbers and hyphens.";
  if (handle.startsWith("-") || handle.endsWith("-") || handle.includes("--")) return "Hyphens go between letters, one at a time.";
  if (RESERVED.has(handle)) return "That word is kept for the app itself.";
  return null;
}
