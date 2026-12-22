import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE.name}: ${SITE.tagline}`,
    short_name: SITE.name,
    description: SITE.description,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: SITE.themeColor,
    icons: [{ src: "/icon.svg", type: "image/svg+xml", sizes: "any" }, { src: "/apple-icon", type: "image/png", sizes: "180x180" }],
  };
}
