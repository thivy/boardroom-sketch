import { META_POLICY } from "./policy";

/**
 * Runs inside every prototype. It tells the app when the page works or breaks, tries its buttons when
 * the app is testing it, and reports which part somebody points at. It only sends reference numbers.
 */
const HARNESS = `(() => {
  const app = window.parent !== window ? window.parent : null;
  const send = (kind, detail) => app && app.postMessage({ from: "boardroom-poc", kind, ...detail }, "*");
  const problems = [];
  const note = (message) => {
    const text = String(message || "Unknown error").slice(0, 300);
    if (problems.includes(text) || problems.length > 8) return;
    problems.push(text);
    send("error", { message: text });
  };
  addEventListener("error", (event) => {
    const failed = event.target && (event.target.src || event.target.href);
    note(failed ? "Could not load " + failed : event.message);
  }, true);
  addEventListener("unhandledrejection", (event) => note(event.reason && (event.reason.message || event.reason)));

  const visible = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 4 && box.height > 4 && getComputedStyle(element).visibility !== "hidden";
  };
  const name = (element) => (element.getAttribute("aria-label") || element.textContent || element.id || "a control").trim().slice(0, 40);

  async function exercise() {
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    const buttons = [...document.querySelectorAll("button, [role=button]")].filter((item) => visible(item) && !item.disabled && item.getAttribute("aria-disabled") !== "true").slice(0, 8);
    const dead = [];
    for (const button of buttons) {
      if (!button.isConnected || !visible(button)) continue;
      const already = ["aria-pressed", "aria-selected", "aria-checked", "aria-current"].some((attribute) => button.hasAttribute(attribute) && button.getAttribute(attribute) !== "false");
      let changed = false;
      const watch = new MutationObserver(() => { changed = true; });
      watch.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      const label = name(button);
      try { button.click(); } catch (error) { note(error.message); }
      await wait(260);
      watch.disconnect();
      if (!changed && !already && !document.querySelector("canvas")) dead.push(label);
    }
    return dead;
  }

  const looksEmpty = () => {
    const body = document.body;
    if (!body) return true;
    const drawn = [...body.querySelectorAll("canvas, svg, img, video")].some(visible);
    const words = body.innerText.replace("Prototype with sample data", "").trim();
    return !drawn && words.length < 15;
  };

  let pointing = false;
  let outlined = null;
  let under;
  const outline = (element) => {
    if (outlined === element) return;
    if (outlined) outlined.style.outline = outlined.dataset.outlineBefore || "";
    outlined = element;
    if (element) {
      element.dataset.outlineBefore = element.style.outline;
      element.style.outline = "3px solid #2f55d4";
      element.style.outlineOffset = "2px";
    }
  };
  const point = (event) => {
    if (!pointing) return;
    event.preventDefault();
    event.stopPropagation();
    const part = event.target instanceof Element ? event.target.closest("[data-ref]") : null;
    if (event.type === "pointermove" && part === under) return;
    under = part;
    outline(part);
    send("point", { ref: part ? part.getAttribute("data-ref") : null, picked: event.type === "click" });
  };
  for (const type of ["pointermove", "pointerdown", "click"]) addEventListener(type, point, true);

  let comparing;
  addEventListener("click", (event) => {
    if (!comparing || !(event.target instanceof Element)) return;
    const control = event.target.closest("button, a, [role=button], [data-ref]");
    if (!control) return;
    const ref = comparing;
    const guest = /\\bguest\\b/i.test(name(control));
    setTimeout(() => {
      const signIn = /\\b(?:sign[ -]?in|log[ -]?in|password)\\b/i.test(document.body.innerText || "")
        || [...document.querySelectorAll("input[type=password]")].some(visible);
      send("tried", { ref, guest, signIn });
    }, 500);
  }, true);

  addEventListener("message", async (event) => {
    if (!app || event.source !== app || !event.data || event.data.to !== "boardroom-poc") return;
    const { kind } = event.data;
    if (kind === "ping") send("pong", {});
    if (kind === "locate" && /^p\\d+$/.test(event.data.ref)) {
      comparing = event.data.ref;
      const match = [...document.querySelectorAll("[data-ref]")].find((item) =>
        item.getAttribute("data-ref") === comparing && visible(item));
      outline(match || null);
      if (match) match.scrollIntoView({ block: "nearest" });
      send("located", { ref: comparing, found: !!match });
    }
    if (kind === "pointing") {
      pointing = event.data.on === true;
      document.documentElement.style.cursor = pointing ? "help" : "";
      under = undefined;
      if (!pointing) outline(null);
    }
    if (kind === "test") {
      const dead = await exercise();
      send("tested", { problems, dead, empty: looksEmpty() });
    }
  });
  addEventListener("keydown", (event) => { if (event.key === "Escape") send("escape", {}); });
  addEventListener("load", () => setTimeout(() => send("ready", { problems, empty: looksEmpty() }), 700));
})();`;

/** Around everything the app adds, so a page can be handed back to the model as it was written. */
const OPEN = "<!--boardroom-->";
const CLOSE = "<!--/boardroom-->";

const BADGE = `${OPEN}<div data-boardroom-badge style="position:fixed;left:12px;bottom:12px;z-index:2147483647;padding:4px 10px;border-radius:999px;font:500 11px/1.5 system-ui,sans-serif;letter-spacing:.02em;color:#1d2433;background:rgba(255,255,255,.88);border:1px solid rgba(29,36,51,.18);pointer-events:none">Prototype with sample data</div>${CLOSE}`;

/** The page as it is stored, shown and downloaded: the policy first, before anything can run. */
export function finishPage(html: string): string {
  const head = `${OPEN}<meta http-equiv="Content-Security-Policy" content="${META_POLICY}"><script>${HARNESS}</script>${CLOSE}`;
  const withHead = /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (tag) => `${tag}${head}`)
    : html.replace(/<html[^>]*>/i, (tag) => `${tag}<head>${head}</head>`);
  const end = withHead.toLowerCase().lastIndexOf("</body>");
  return end === -1 ? `${withHead}${BADGE}` : withHead.slice(0, end) + BADGE + withHead.slice(end);
}

/** The page as the model wrote it, without what the app added. */
export const originalPage = (html: string) =>
  html.replace(/<!--boardroom-->[\s\S]*?<!--\/boardroom-->/g, "");
