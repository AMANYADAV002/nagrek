import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") ?? "";
const supabaseWs = supabase.replace(/^http/, "ws");

function publicOrigin(name: string): string {
  const value = process.env[name];
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.origin;
  } catch {
    return "";
  }
}

const mapHosts = [publicOrigin("NEXT_PUBLIC_MAP_PMTILES_URL"), publicOrigin("NEXT_PUBLIC_MAP_STYLE_URL")].filter(Boolean).join(" ");
// The map loads these directly in the browser. Do not proxy the tiles.
const maptoolkit = "https://styles.maptoolkit.org https://tiles.maptoolkit.org https://fonts.maptoolkit.org https://icons.maptoolkit.org https://static.maptoolkit.net https://tiles.mapterhorn.com https://www.maptoolkit.org https://tiles.maps.eox.at";

/**
 * Inline scripts are allowed because Next.js injects its bootstrap inline; everything else
 * is limited to this site, Supabase (data, Realtime, signed Storage URLs), Razorpay Checkout, and OpenFreeMap tiles.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' blob: 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline' https://static.maptoolkit.net",
  `img-src 'self' data: blob: https://images.unsplash.com https://images.hostinger.com https://*.giphy.com https://media.giphy.com https://media0.giphy.com https://media1.giphy.com https://media2.giphy.com https://media3.giphy.com https://media4.giphy.com https://i.giphy.com https://*.tenor.com https://media.tenor.com https://c.tenor.com https://tiles.openfreemap.org ${maptoolkit} ${mapHosts} ${supabase}`,
  `media-src 'self' blob: ${supabase}`,
  "font-src 'self' data: https://fonts.maptoolkit.org https://static.maptoolkit.net",
  `connect-src 'self' ${supabase} ${supabaseWs} https://api.razorpay.com https://lumberjack.razorpay.com https://api.open-meteo.com https://get.geojs.io https://tiles.openfreemap.org ${maptoolkit} ${mapHosts}${dev ? " ws:" : ""}`,
  "frame-src https://api.razorpay.com https://checkout.razorpay.com",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera and mic for calls, location for the approximate area; nothing else.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self), payment=(self \"https://checkout.razorpay.com\"), usb=(), interest-cohort=()" },
  ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  // Chrome often opens 127.0.0.1 or the LAN address. Those were rejected with 403,
  // the map chunk never loaded, and the dev client reloaded the page in a loop.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*", "172.*.*.*"],
  experimental: {
    serverActions: {
      allowedOrigins: ["127.0.0.1:3000", "localhost:3000", "192.168.*.*:3000", "10.*.*.*:3000", "172.*.*.*:3000"],
    },
  },
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.hostinger.com" },
      { protocol: "https", hostname: "i.giphy.com" },
      { protocol: "https", hostname: "media.giphy.com" },
      { protocol: "https", hostname: "media0.giphy.com" },
      { protocol: "https", hostname: "media1.giphy.com" },
      { protocol: "https", hostname: "media2.giphy.com" },
      { protocol: "https", hostname: "media3.giphy.com" },
      { protocol: "https", hostname: "media4.giphy.com" },
    ],
  },
  async rewrites() {
    return [{ source: "/maplibre-gl-worker.cjs", destination: "/maplibre-gl-worker" }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    // A stray lockfile in the user's home folder would otherwise be picked as the workspace root.
    root: __dirname,
    rules: {
      // Project CSS only. Running Tailwind on node_modules CSS (MapLibre) makes
      // Turbopack emit a root-chunk "restart" on every subscribe, which reloads the page.
      "*.css": {
        condition: { not: "foreign" },
        loaders: ["@tailwindcss/turbopack"],
      },
    },
  },
};

export default nextConfig;
