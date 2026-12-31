import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["@react-pdf/renderer"],
  experimental: { serverActions: { bodySizeLimit: "2mb" } }, // client logo uploads (1 MB max, checked in the action)
  // Plan, Task updates, Old tasks, Backlog and Approvals were removed; old links land on the home page
  async redirects() {
    return ["/plan", "/updates", "/review", "/backlog", "/approvals"].map((source) => ({ source, destination: "/", permanent: false }));
  },
  webpack: (cfg) => {
    cfg.resolve.alias = { ...(cfg.resolve.alias ?? {}), "@": root };
    return cfg;
  },
};
export default nextConfig;
