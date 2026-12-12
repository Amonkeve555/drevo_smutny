import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  outputFileTracingIncludes: { "/prototype": ["./index.html"] },
};
export default config;
