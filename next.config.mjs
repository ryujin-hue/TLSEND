import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
};

initOpenNextCloudflareForDev();
export default nextConfig;
