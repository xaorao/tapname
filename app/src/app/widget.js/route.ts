export const dynamic = "force-static";

/**
 * The script a creator puts on their own website. It draws a pay button, or a floating one in the corner, that
 * opens the creator's pay page in a new tab. It never shows the pay screen inside the other site: approving a
 * payment with a passkey must happen on our own address, where the visitor can see who they are paying.
 *
 *   <script async src="https://<our site>/widget.js" data-name="mochi" data-mode="floating" data-label="Send me a treat"></script>
 */
const SCRIPT = `(function () {
  var s = document.currentScript;
  if (!s) return;
  var name = (s.getAttribute("data-name") || "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9.-]{1,40}$/.test(name)) return;
  var origin = new URL(s.src).origin;
  var amount = parseInt(s.getAttribute("data-amount") || "", 10);
  var a = document.createElement("a");
  a.href = origin + "/" + name + "/pay" + (amount >= 50 && amount <= 50000 ? "?amount=" + amount : "");
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = s.getAttribute("data-label") || "Send me a treat";
  a.setAttribute("data-tapname", name);
  var floating = s.getAttribute("data-mode") === "floating";
  a.style.cssText =
    "display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:999px;" +
    "background:#FF9EBB;color:#3B2A3A;border:3px solid #3B2A3A;box-shadow:0 5px 0 #3B2A3A;" +
    "font:800 16px/1 system-ui,-apple-system,'Segoe UI',sans-serif;text-decoration:none;cursor:pointer;" +
    (floating ? "position:fixed;right:18px;bottom:22px;z-index:2147483000;" : "");
  if (floating) document.body.appendChild(a);
  else s.parentNode.insertBefore(a, s);
})();
`;

export function GET() {
  return new Response(SCRIPT, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
