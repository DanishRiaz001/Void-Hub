import type { MetadataRoute } from "next";
import { siteUrl } from "@/content/site";
import { getCatalogue } from "@/lib/catalogue";
import { LINES } from "@/lib/data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const { products } = await getCatalogue();
  const pages = ["", "/catalogue", "/private-label", "/samples", "/factory", "/contact", "/privacy"];
  return [
    ...pages.map((p) => ({ url: base + p, changeFrequency: "monthly" as const, priority: p === "" ? 1 : 0.7 })),
    ...LINES.map((l) => ({ url: `${base}/catalogue/${l.id}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...products.map((p) => ({ url: `${base}/products/${p.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
  ];
}
