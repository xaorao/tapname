/** Reads "name amount" lines. The amount is in dollars; a leading $ and a comma or tab between the two are fine. */
export function parseLines(text: string): { line: string; who: string; cents: number; problem?: string }[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(\S+?)[\s,;]+\$?(\d+(?:\.\d{1,2})?)$/);
      if (!m) return { line, who: "", cents: 0, problem: "Write a name, a space, then an amount." };
      const cents = Math.round(Number(m[2]) * 100);
      if (cents < 50 || cents > 50_000) return { line, who: m[1], cents, problem: "The amount must be from $0.50 to $500." };
      return { line, who: m[1], cents };
    });
}
