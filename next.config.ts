import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/onboarding/invite/*": ["./assets/email/new-hire/*.pdf", "./assets/email/new-hire/employee-handbook-v1.pdf.base64"],
    "/api/employees/onboarding": ["./assets/email/new-hire/*.pdf", "./assets/email/new-hire/employee-handbook-v1.pdf.base64"],
  },
  async headers() {
    return [{
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
      ],
    }];
  },
};

export default nextConfig;
