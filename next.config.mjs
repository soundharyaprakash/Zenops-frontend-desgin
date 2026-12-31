/** @type {import('next').NextConfig} */
const INCIDENT_APP_URL = (process.env.INCIDENT_APP_URL || "http://localhost:3001").replace(
  /\/+$/,
  ""
);

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["lucide-react"],
  images: {
    unoptimized: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  async rewrites() {
    return [
      {
        source: "/incidents",
        destination: `${INCIDENT_APP_URL}/incidents`,
      },
      {
        source: "/incidents/:path+",
        destination: `${INCIDENT_APP_URL}/incidents/:path+`,
      },
      {
        source: "/portal/:path+",
        destination: `${INCIDENT_APP_URL}/portal/:path+`,
      },
      {
        source: "/incidents-static/:path+",
        destination: `${INCIDENT_APP_URL}/incidents-static/:path+`,
      },
    ];
  },
};

export default nextConfig;
