/**
 * A number box that will not take what was typed: it puts the last good value back and says why, in the browser's own
 * message next to the box, instead of changing silently.
 */
export function refuse(el: HTMLInputElement, restore: string, why: string) {
  el.value = restore;
  el.setCustomValidity(why);
  el.reportValidity();
  const clear = () => {
    el.setCustomValidity("");
    el.removeEventListener("input", clear);
  };
  el.addEventListener("input", clear);
  setTimeout(clear, 5000);
}
