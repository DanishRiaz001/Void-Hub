import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { orderId } from "@/lib/orders/forms";
import { loadOrder, loadProducts } from "@/lib/orders/load";
import { pdfProblems } from "@/lib/orders/problems";
import { orderText, showCount, showDate, showMoment, today } from "@/lib/orders/show";
import { progressOf } from "@/lib/orders/steps";
import type { FullOrder } from "@/lib/orders/types";
import { formatMoney, toCents, totalCents } from "@/lib/quote/money";
import { requireWorkspace } from "@/lib/workspace";
import { ActionForm } from "../action-form";
import { changeQuote } from "../actions";
import { ProgressBar } from "../progress";
import { ProductFields } from "../quote-fields";
import { NextStep } from "./next-step";
import { Photos } from "./photos";

export const metadata: Metadata = { title: "Order" };

const productName = (order: FullOrder) => order.quoted_product_name ?? order.products?.name;

function quoteLines(order: FullOrder): [string, string][] {
  const cents = order.unit_price === null ? null : toCents(order.unit_price);
  return [
    ["Product", productName(order) ?? "Not chosen"],
    ["Quantity", showCount(order.quantity)],
    ["Price each", cents === null ? "Not set" : formatMoney(cents, order.currency)],
    ["Total", cents === null ? "Not set" : formatMoney(totalCents(cents, order.quantity), order.currency)],
    ["Delivery date", order.delivery_date ? showDate(order.delivery_date) : "Not set"],
    ["Valid until", order.valid_until ? showDate(order.valid_until) : "Not set"],
    ["Payment terms", order.payment_terms ?? "Not set"],
  ];
}

const doneLines = (order: FullOrder) =>
  (
    [
      ["Quote confirmed", order.quote_approved_at],
      ["Sample sent", order.sample_sent_at],
      ["Sample accepted", order.sample_accepted_at],
      ["Sample skipped", order.sample_skipped_at],
      ["Deposit received", order.deposit_received_at],
      ["Quality photos approved", order.quality_approved_at],
      ["Balance received", order.balance_received_at],
    ] as const
  ).filter((line): line is [(typeof line)[0], string] => line[1] !== null);

function Lines({ lines }: { lines: readonly (readonly [string, string])[] }) {
  return (
    <dl className="space-y-2.5">
      {lines.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
          <dt className="text-quiet">{label}</dt>
          <dd className="font-semibold whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const desk = await requireWorkspace();
  const id = orderId.safeParse((await params).id);
  const order = id.success ? await loadOrder(desk, id.data) : null;
  if (!order) notFound();

  const day = today();
  const progress = progressOf(order, day);
  const problems = pdfProblems(order, desk.workspace, day);
  const canChangeQuote = !order.deposit_received_at;
  const products = canChangeQuote ? await loadProducts(desk) : [];
  const { data: links } = order.quality_photo_paths.length
    ? await desk.supabase.storage.from("quality-photos").createSignedUrls(order.quality_photo_paths, 60 * 60)
    : { data: [] };
  const photos = order.quality_photo_paths.map((path) => ({
    path,
    url: links?.find((link) => link.path === path)?.signedUrl ?? null,
  }));
  const done = doneLines(order);

  return (
    <>
      <PageHeader
        above="Order"
        title={order.companies.name}
        description={orderText(order.quantity, productName(order))}
        actions={<ButtonLink href="/orders" look="outline">All orders</ButtonLink>}
      />
      <Panel title="Next step" tone={progress.ownerMustAct ? "act" : "plain"}>
        <div className="mb-6 max-w-xl space-y-2">
          <ProgressBar progress={progress} />
          <p>
            <span className="text-quiet">Waiting for: </span>
            {progress.waitingFor}
          </p>
        </div>
        <div className="max-w-2xl">
          <NextStep order={order} />
        </div>
      </Panel>

      {(order.stage === "making" || photos.length > 0) && (
        <Panel title="Quality photos">
          <Photos
            orderRef={{ id: order.id, version: order.version }}
            photos={photos}
            canChange={order.stage === "making"}
          />
          {order.quality_approved_at && (
            <p className="mt-4 font-semibold">
              Approved. {order.stage === "making" && "If you add or remove a photo, you must approve them again."}
            </p>
          )}
        </Panel>
      )}

      <Panel title="Quote">
        <Lines lines={quoteLines(order)} />
        <div className="mt-6">
          {problems.length === 0 ? (
            <ButtonLink href={`/orders/${order.id}/quote.pdf`} target="_blank" prefetch={false} look="outline">
              Open the PDF
            </ButtonLink>
          ) : (
            <>
              <p className="font-semibold">The PDF is not ready.</p>
              <ul className="list-disc pl-5">
                {problems.map((problem) => <li key={problem}>{problem}</li>)}
              </ul>
            </>
          )}
        </div>
        {canChangeQuote && (
          <details key={order.version} className="mt-4">
            <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-brand">Change this quote</summary>
            <div className="mt-3 max-w-xl">
              {order.quote_approved_at && (
                <p className="mb-4">This removes your confirmation. You then check the price, dates and terms and confirm again.</p>
              )}
              <ActionForm action={changeQuote.bind(null, { id: order.id, version: order.version })} button="Change quote" look="outline">
                <ProductFields products={products} productId={order.product_id ?? ""} quantity={order.quantity} />
              </ActionForm>
            </div>
          </details>
        )}
      </Panel>

      {done.length > 0 && (
        <Panel title="Done so far">
          <Lines lines={done.map(([label, moment]) => [label, showMoment(moment)] as const)} />
        </Panel>
      )}
    </>
  );
}
