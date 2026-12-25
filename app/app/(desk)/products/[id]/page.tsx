import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { certificateMissing } from "@/lib/products/details";
import { getProduct, signPhotos } from "@/lib/products/records";
import { requireWorkspace } from "@/lib/workspace";
import { ProductEditor } from "../product-editor";
import { ShowButton } from "../show-button";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: PageProps<"/products/[id]">) {
  const { supabase, workspace } = await requireWorkspace();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const product = await getProduct(supabase, workspace.id, id);
  if (!product) notFound();
  const photos = await signPhotos(supabase, product.photo_paths);

  return (
    <>
      <PageHeader above="Edit product" title={product.name} />
      {certificateMissing(product) && (
        <Panel tone="act" title="This product cannot be offered yet">
          <p>It needs a certificate. Add the file below, then save.</p>
        </Panel>
      )}
      <ProductEditor
        saved={{
          id: product.id,
          name: product.name,
          category: product.category,
          description: product.description,
          fabric: product.fabric ?? "",
          sizes: product.sizes.join(", "),
          minimumOrder: product.minimum_order?.toString() ?? "",
          samplePrice: product.sample_price ?? "",
          currency: product.currency,
          leadTimeDays: product.lead_time_days?.toString() ?? "",
          certificateNeeded: product.certificate_needed,
          levels: product.price_tiers.map((level) => ({ quantity: String(level.min_quantity), price: level.unit_price })),
          photos: product.photo_paths.map((path) => ({ path, url: photos.get(path) })),
          certificate: product.certificate_path,
        }}
      />
      <Panel title={product.is_active ? "Stop offering this product" : "This product is hidden"}>
        <p className="mb-4 text-quiet">
          {product.is_active
            ? "Hiding keeps everything you wrote. You can show the product again at any time."
            : "Show it again to offer it to buyers."}
        </p>
        <div className="max-w-xs">
          <ShowButton id={product.id} shown={product.is_active} name={product.name} />
        </div>
      </Panel>
    </>
  );
}
