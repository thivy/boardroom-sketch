import { useId } from "react";

/** A single panoramic cover, cropped from its right edge so the sun stays in view. */
export function Landscape() {
  const id = useId();
  return (
    <div className="absolute inset-0 isolate overflow-hidden bg-[#344874]" aria-hidden="true">
      <svg
        viewBox="0 0 1440 300"
        preserveAspectRatio="xMaxYMid slice"
        className="absolute inset-0 size-full"
      >
        <defs>
          <linearGradient id={`${id}-sky`} x2="0" y2="1">
            <stop stopColor="#708bca" />
            <stop offset=".45" stopColor="#d9bdd2" />
            <stop offset=".68" stopColor="#ffdbb1" />
            <stop offset="1" stopColor="#839cca" />
          </linearGradient>
          <linearGradient id={`${id}-water`} x2=".05" y2="1">
            <stop stopColor="#c1b5ce" />
            <stop offset="1" stopColor="#5376a6" />
          </linearGradient>
          <radialGradient id={`${id}-light`}>
            <stop stopColor="#ffdfb3" stopOpacity=".88" />
            <stop offset="1" stopColor="#ffc99b" stopOpacity="0" />
          </radialGradient>
          <filter id={`${id}-grain`}>
            <feTurbulence baseFrequency=".64" stitchTiles="stitch" numOctaves="3" />
          </filter>
        </defs>
        <path fill={`url(#${id}-sky)`} d="M0 0H1440V300H0Z" />
        <ellipse cx="1130" cy="136" rx="370" ry="215" fill={`url(#${id}-light)`} />
        <circle cx="1130" cy="131" r="44" fill="#fff6d8" />
        <path
          fill="#b4a9c6"
          d="m0 80 380 10 184 75 175-49 31 6 63-22 39 12 68 22 69 13 22 8 38-2 83 25 101-49 187-16v112H0Z"
        />
        <path
          fill="#8b91b8"
          d="M0 65 517 98l152 49 68-7 82 17 69-15 39 7 40-1 56 14 71 26 65-20 35-17 57-11 71-40 53-14 65-23v142H0Z"
        />
        <path
          fill="#687ba6"
          d="m0 76 385 20 77 35 134-22 56 13 94 40 62-4 35 8 37 3 16 7 32-9 39 5 42 12 67 10 176-11 188-40v72H0Z"
        />
        <path fill={`url(#${id}-water)`} d="M0 194H1440V300H0Z" />
        <path
          fill="#435e90"
          d="m0 60 452 44 63 31 52-6 84 16 35 12 73 15 51 18 95 8-31 4-333 9L0 249Z"
        />
        <path fill="#4d648e" d="M1440 86l-104 34-38 22-46 9-61 31-42 8-33 8 78 2 246 5Z" />
        <path fill="#304b7c" d="M1440 129l-54 12-41 7-69 32-32 6-11 8-66 15 101 4 172 15Z" />
        <path
          fill="#2d4878"
          d="M0 158c239 33 375-103 538-46l134 57 58 10 37 17 27 5 94 21-66 6-205 13L0 276Z"
        />
        <path
          fill="#233c67"
          d="M1440 155l-31 16-14 3-58 20-30 17-58 9-34 8-22 1-62 12 87 3 222 17Z"
        />
        <path
          fill="#172e55"
          d="M0 57c164 14 322 132 505 120l74 10 59 12 44 3 84 26 62 10 97 27 51 13-75 22H0Z"
        />
        <path fill="#142845" d="M1440 208l-62 24-29 7-61 24-91 15-66 22h309Z" />
        <g fill="none" stroke="#fff1ce" strokeLinecap="round">
          <path
            opacity=".75"
            d="M1084 199h55m-25 3h40m-68 4h45m-18 3h29m-44 3h26m-4 4h20m-44 5h16m14 4h9m-37 5h12m-7 10h9"
          />
          <path
            opacity=".32"
            d="M847 215h80m45 7h60m-117 13h67m69 21h62m-211-8h21m208 17h45m-197 23h49m-134-82h28m72-5h29"
          />
        </g>
        <path
          d="M943 77q7-3 12 3 2-6 11-7m14-15q4-2 9 2 3-5 8-5m-80 37q3-2 8 1 2-4 7-4"
          stroke="#35405e"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
        <path filter={`url(#${id}-grain)`} opacity=".13" d="M0 0H1440V300H0Z" />
      </svg>
      <div className="absolute inset-0 bg-linear-to-r from-[#142342]/90 via-[#1b2d53]/45 via-40% to-transparent to-75% max-sm:via-[#192d52]/55" />
      <div className="absolute inset-0 bg-linear-to-t from-[#08152c]/30 to-transparent to-55%" />
    </div>
  );
}
