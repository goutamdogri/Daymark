import type { VercelConfig } from "@vercel/config/v1";

const backend = process.env.BACKEND_URL?.trim().replace(/\/+$/, "");
if (!backend && process.env.VERCEL_ENV === "production") {
  throw new Error("Set BACKEND_URL in Vercel Production");
}
if (
  backend &&
  (!backend.startsWith("https://") || new URL(backend).origin !== backend)
) {
  throw new Error("BACKEND_URL must be an HTTPS origin without a path");
}

export const config: VercelConfig = {
  framework: "vite",
  buildCommand: "npm run build",
  outputDirectory: "dist",
  regions: ["sin1"],
  rewrites: backend
    ? [
        {
          source: "/api/:path((?!mail$).*)",
          destination: `${backend}/api/:path`,
        },
      ]
    : [],
  headers: [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
        {
          key: "Content-Security-Policy",
          value:
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        },
      ],
    },
  ],
};
