import type { Metadata } from "next";
import { CataloguePage } from "@/components/CataloguePage";

export const metadata: Metadata = {
  title: "Catalogue",
  description: "Private label hoodies, tracksuits, teamwear, socks, motorbike suits and medical tools. Base styles with your label, colours and packaging.",
  alternates: { canonical: "/catalogue" },
};

export default function Page() {
  return <CataloguePage line={null} />;
}
