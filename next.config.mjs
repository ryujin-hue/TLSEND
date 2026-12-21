/** @type {import('next').NextConfig} */
const nextConfig = {
  // Let Vercel manage the standard Next.js build output and static assets.
  // `standalone` is intended for self-hosted Node/Docker deployments and
  // omits `.next/static` from the standalone folder unless copied manually.
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
