import type { NextConfig } from "next";

// Fully static app — all map rendering and zonal stats run client-side
// (MapLibre + COG via geotiff.js), so we export a static site with no server.
// Output lands in ./out and can be served by any static host.
const nextConfig: NextConfig = {
  output: "export",
  images: {
    // next/image optimization needs a server; disable it for static export.
    unoptimized: true,
  },
};

export default nextConfig;
