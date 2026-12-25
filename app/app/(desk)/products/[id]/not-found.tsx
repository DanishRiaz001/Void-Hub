import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";

export default function ProductNotFound() {
  return (
    <>
      <PageHeader title="Product not found" />
      <EmptyState title="There is no product at this address." action={<ButtonLink href="/products">Back to Products</ButtonLink>}>
        It may have been removed, or the address may have a typing mistake.
      </EmptyState>
    </>
  );
}
