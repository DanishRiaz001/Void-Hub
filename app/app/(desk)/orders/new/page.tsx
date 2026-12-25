import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Select } from "@/components/ui/fields";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/states";
import { orderId } from "@/lib/orders/forms";
import { loadLead, loadLeads, loadProducts } from "@/lib/orders/load";
import { requireWorkspace } from "@/lib/workspace";
import { ActionForm } from "../action-form";
import { makeQuote } from "../actions";
import { ProductFields } from "../quote-fields";

export const metadata: Metadata = { title: "New quote" };

export default async function NewQuotePage({ searchParams }: PageProps<"/orders/new">) {
  const desk = await requireWorkspace();
  const asked = orderId.safeParse((await searchParams).company);
  const [leads, products, lead] = await Promise.all([
    loadLeads(desk),
    loadProducts(desk),
    asked.success ? loadLead(desk, asked.data) : null,
  ]);
  const header = <PageHeader title="New quote" description="Choose the buyer, the product and how many. You confirm the price next." />;

  if (lead?.status === "stopped") {
    return (
      <>
        {header}
        <EmptyState title="Do not contact" action={<ButtonLink href="/orders">Back to orders</ButtonLink>}>
          {`${lead.name} asked for no contact, so you cannot make a quote.`}
        </EmptyState>
      </>
    );
  }
  if (leads.length === 0 || products.length === 0) {
    const [title, text, href, label] =
      leads.length === 0
        ? ["No leads yet.", "A quote needs a buyer. Add a lead first.", "/leads", "Go to Leads"]
        : ["No products yet.", "A quote needs a product with prices. Add one first.", "/products", "Go to Products"];
    return (
      <>
        {header}
        <EmptyState title={title} action={<ButtonLink href={href}>{label}</ButtonLink>}>{text}</EmptyState>
      </>
    );
  }
  const choices = lead && !leads.some(({ id }) => id === lead.id) ? [lead, ...leads] : leads;
  return (
    <>
      {header}
      <Panel>
        <div className="max-w-xl">
          <ActionForm action={makeQuote} button="Make quote">
            <Select label="Lead" name="company" defaultValue={lead?.id ?? ""} required>
              <option value="">Choose a lead</option>
              {choices.map(({ id, name }) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </Select>
            <ProductFields products={products} />
          </ActionForm>
        </div>
      </Panel>
    </>
  );
}
