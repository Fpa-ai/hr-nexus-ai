import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@pulsefeedback/shared'],
  async redirects() {
    return [
      { source: '/campaigns', destination: '/programs', permanent: false },
      { source: '/campaigns/:path*', destination: '/programs/:path*', permanent: false },
    ];
  },
};

export default nextConfig;
