import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // FilmRoom is served inside the Uenohara Sunrise schedule app at its /film path (see src/lib/sunrise.ts)
  basePath: "/film",
  // the old root address still lands on FilmRoom
  async redirects() {
    return [{ source: "/", destination: "/film", basePath: false, permanent: false }];
  },
  // Allow accessing the dev server from other devices on the LAN (e.g. a phone
  // on the same Wi-Fi) — Next 16 blocks cross-origin dev resources by default.
  allowedDevOrigins: ["192.168.0.118"],
};

export default nextConfig;
