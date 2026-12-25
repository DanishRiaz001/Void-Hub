import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { hasWorkspace } from "@/lib/leads/records";
import { listProducts, signPhotos } from "@/lib/products/records";
import { requireWorkspace } from "@/lib/workspace";
import { ProductCard } from "./product-card";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  if (!(await hasWorkspace())) {
    return (
      <>
        <PageHeader title="Products" />
        <EmptyState title="No workspace yet." action={<ButtonLink href="/">Back to Today</ButtonLink>}>Your account is not linked to a workspace, so there is nothing to show.</EmptyState>
      </>
    );
  }
  const { supabase, workspace } = await requireWorkspace();
  const showHidden = (await searchParams).show === "hidden";
  const products = await listProducts(supabase, workspace.id);
  const active = products.filter((product) => product.is_active);
  const hidden = products.filter((product) => !product.is_active);
  const shown = showHidden ? hidden : active;
  const photos = await signPhotos(supabase, shown.flatMap((product) => product.photo_paths.slice(0, 1)));
  const add = <ButtonLink href="/products/new">Add a product</ButtonLink>;

  return (
    <>
      <PageHeader
        title="Products"
        description="AI uses only what you write here, so it never invents a price or a certificate."
        actions={products.length > 0 && add}
      />
      {(hidden.length > 0 || showHidden) && (
        <Tabs
          label="Which products to show"
          items={[
            { href: "/products", label: `In use (${active.length})`, selected: !showHidden },
            { href: "/products?show=hidden", label: `Hidden (${hidden.length})`, selected: showHidden },
          ]}
        />
      )}
      {shown.length > 0 ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3.5 md:gap-6">
          {shown.map((product) => (
            <li key={product.id} className="flex">
              <ProductCard product={product} photo={photos.get(product.photo_paths[0])} />
            </li>
          ))}
        </ul>
      ) : showHidden ? (
        <EmptyState title="No hidden products." action={<ButtonLink href="/products">See products in use</ButtonLink>}>
          When you hide a product, it waits here until you show it again.
        </EmptyState>
      ) : products.length > 0 ? (
        <EmptyState title="All your products are hidden." action={<ButtonLink href="/products?show=hidden">See hidden products</ButtonLink>}>
          Show one again, or add a new one. Buyers are offered only products in use.
        </EmptyState>
      ) : (
        <EmptyState title="No products yet." action={add}>
          Add your first product with its photos and prices. Then you can offer it to buyers.
        </EmptyState>
      )}
    </>
  );
}
