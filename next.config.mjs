// a new ID for every build, so an open app can tell when a newer version has gone live. Set once here so the
// build's worker processes (which load this file again) all use the same one.
process.env.NEXT_PUBLIC_BUILD_ID ||= process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now());

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // a check build can go elsewhere (NEXT_DIST_DIR=.next-check) without touching a running dev server's .next
  distDir: process.env.NEXT_DIST_DIR || '.next',
  env: { NEXT_PUBLIC_BUILD_ID: process.env.NEXT_PUBLIC_BUILD_ID },
  // sign in and sign up both live on / (the onboarding screens link to them by these names too)
  async redirects() {
    return [
      { source: '/login', destination: '/', permanent: false },
      { source: '/signup', destination: '/?auth=signup', permanent: false },
    ];
  },
};

export default nextConfig;
