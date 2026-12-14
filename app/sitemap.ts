import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site/brand";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/review", "/impressum", "/datenschutz"].map((p) => ({ url: new URL(p, siteUrl()).toString() }));
}
