import type { MetadataRoute } from "next";
import { home } from "@/features/landing/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/"] },
    sitemap: home + "sitemap.xml",
  };
}
