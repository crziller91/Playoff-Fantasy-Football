/** @type {import('next').NextConfig} */
const nextConfig = {
  // Stop other websites from showing this app inside an invisible frame and
  // tricking signed-in admins into clicking its buttons (clickjacking).
  // X-Frame-Options covers older browsers; frame-ancestors is the modern rule.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
};

export default nextConfig;
