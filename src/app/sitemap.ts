import type { MetadataRoute } from "next";
import { home } from "@/features/landing/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: home }];
}
