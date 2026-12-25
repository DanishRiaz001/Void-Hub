import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { requireWorkspace } from "@/lib/workspace";
import { ProductEditor } from "../product-editor";

export const metadata: Metadata = { title: "Add a product" };

export default async function NewProductPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader title="Add a product" description="Only the name and category are needed now. You can fill in the rest later." />
      <ProductEditor />
    </>
  );
}
