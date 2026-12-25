import { orderId } from "@/lib/orders/forms";
import { loadOrder } from "@/lib/orders/load";
import { quotePdf } from "@/lib/orders/pdf";
import { pdfProblems } from "@/lib/orders/problems";
import { today } from "@/lib/orders/show";
import { requireWorkspace } from "@/lib/workspace";

const refuse = (status: number, text: string) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

export async function GET(_request: Request, { params }: RouteContext<"/orders/[id]/quote.pdf">) {
  const desk = await requireWorkspace();
  const id = orderId.safeParse((await params).id);
  const order = id.success ? await loadOrder(desk, id.data) : null;
  if (!order) return refuse(404, "This order was not found.");

  const { workspace } = desk;
  const problems = pdfProblems(order, workspace, today());
  if (problems.length) return refuse(409, `The PDF is not ready.\n${problems.join("\n")}`);

  const pdf = await quotePdf({
    id: order.id,
    confirmedAt: order.quote_approved_at!,
    workspaceName: workspace.name,
    senderName: workspace.sender_name!,
    postalAddress: workspace.postal_address!,
    buyerName: order.companies.name,
    productName: (order.quoted_product_name ?? order.products?.name)!,
    quantity: order.quantity,
    unitPrice: order.unit_price!,
    currency: order.currency,
    deliveryDate: order.delivery_date!,
    paymentTerms: order.payment_terms!,
    validUntil: order.valid_until!,
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="quote-${order.id.slice(0, 8)}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
