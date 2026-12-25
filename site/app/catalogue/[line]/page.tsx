import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CataloguePage } from "@/components/CataloguePage";
import { LINES, isLine } from "@/lib/data";

export const dynamicParams = false;
export function generateStaticParams() {
  return LINES.map((l) => ({ line: l.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ line: string }> }): Promise<Metadata> {
  const { line } = await params;
  const l = LINES.find((x) => x.id === line);
  if (!l) return {};
  return { title: `${l.name} made in Pakistan`, description: l.seo, alternates: { canonical: `/catalogue/${l.id}` } };
}

export default async function Page({ params }: { params: Promise<{ line: string }> }) {
  const { line } = await params;
  if (!isLine(line)) notFound();
  return <CataloguePage line={line} />;
}
