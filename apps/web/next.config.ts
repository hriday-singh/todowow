import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp", "heic-decode"],
  transpilePackages: ["@todowow/shared"],
};

export default nextConfig;
