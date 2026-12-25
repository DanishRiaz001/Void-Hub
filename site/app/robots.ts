import type { MetadataRoute } from "next";
import { SITE, siteUrl } from "@/content/site";

export default function robots(): MetadataRoute.Robots {
  // Until launch, ask every crawler to stay away so placeholder pages are never indexed.
  if (!SITE.ready) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return { rules: [{ userAgent: "*", allow: "/", disallow: "/api/" }], sitemap: `${siteUrl()}/sitemap.xml` };
}
