import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow the development client to hydrate when the preview is opened from
  // another device on the local network (for example, an iPhone at 192.168.1.2).
  allowedDevOrigins: ["192.168.1.2"],
  transpilePackages: ["@portfolio/spectral-glass"],
  turbopack: {
    rules: {
      "*.wgsl": {
        loaders: ["@vgpu/wgsl/loader-webpack"],
        as: "*.js",
      },
    },
  },
  webpack(config) {
    config.module.rules.push({
      test: /\.wgsl$/,
      use: "@vgpu/wgsl/loader-webpack",
    });
    return config;
  },
};

export default nextConfig;
