import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @lobehub/icons 以 ESM 分发，内部依赖 @lobehub/ui，两者均需 transpile
  transpilePackages: ["@lobehub/icons", "@lobehub/ui"],
  turbopack: {
    // 固定模块解析根目录为 frontend/ 目录
    // 若从 monorepo 根目录启动进程，Turbopack 默认以 CWD 作为解析起点，
    // 会导致 tailwindcss 等依赖无法在正确的 node_modules 中找到
    root: __dirname,
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:58000/api/:path*",
      },
    ];
  },
};

export default nextConfig;
