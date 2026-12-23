/**
 * The only addresses a prototype may load anything from. Fixed versions, all of which run in a browser
 * without a build step.
 */
export const LIBRARIES = [
  {
    name: "React 18 with htm",
    use: "Globals React, ReactDOM and htm. Write markup as html`<div>…</div>` with const html = htm.bind(React.createElement). No JSX.",
    urls: [
      "https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js",
      "https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js",
      "https://cdn.jsdelivr.net/npm/htm@3.1.1/dist/htm.umd.js",
    ],
  },
  {
    name: "Vue 3",
    use: "Global Vue. Templates are written in the page.",
    urls: ["https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.global.prod.js"],
  },
  {
    name: "Tailwind CSS 4",
    use: "Reads the classes in the page.",
    urls: ["https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.1.13/dist/index.global.js"],
  },
  {
    name: "Motion",
    use: "Global Motion: Motion.animate, Motion.spring, Motion.stagger.",
    urls: ["https://cdn.jsdelivr.net/npm/motion@12.23.12/dist/motion.js"],
  },
  {
    name: "Three.js",
    use: "Global THREE. No add-ons.",
    urls: ["https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"],
  },
  {
    name: "D3 7",
    use: "Global d3.",
    urls: ["https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"],
  },
  {
    name: "Chart.js 4",
    use: "Global Chart.",
    urls: ["https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.js"],
  },
  ...(
    [
      ["Inter", "inter"],
      ["DM Sans", "dm-sans"],
      ["Outfit", "outfit"],
      ["Nunito", "nunito"],
      ["Space Grotesk", "space-grotesk"],
      ["Fraunces", "fraunces"],
      ["Lora", "lora"],
      ["JetBrains Mono", "jetbrains-mono"],
    ] as const
  ).map(([name, slug]) => ({
    name: `The ${name} font`,
    use: `A stylesheet. The family is '${name} Variable'.`,
    urls: [`https://cdn.jsdelivr.net/npm/@fontsource-variable/${slug}@5.2.6/index.css`],
  })),
];

export const APPROVED = new Set(LIBRARIES.flatMap((library) => library.urls));

/** A package's own folder, so a font's stylesheet may load the font files beside it. */
const folderOf = (url: string) => /^https:\/\/[^/]+\/npm\/(?:@[^/]+\/)?[^/]+\//.exec(url)![0];
const folders = [...new Set([...APPROVED].map(folderOf))].join(" ");

/**
 * What a prototype may do. It is code a model wrote from things people said, so it is not trusted: it
 * can draw and react, and nothing in it can reach the network, this app or the person's files.
 */
const POLICY = [
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' ${folders}`,
  `style-src 'unsafe-inline' ${folders}`,
  `font-src data: ${folders}`,
  "img-src data: blob:",
  "media-src data: blob:",
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
];

/** The policy as it travels inside the page, for a copy opened from somebody's own disk. */
export const META_POLICY = POLICY.join("; ");

/** Sent with the page too, so opening its address directly is as locked down as the frame around it. */
export const VIEW_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": [...POLICY, "frame-ancestors 'self'", "sandbox allow-scripts"].join(
    "; ",
  ),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "private, no-store",
};
