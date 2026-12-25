import { Checkbox, Input } from "@/components/ui/fields";
import type { OrderRef } from "@/lib/orders/change";
import { sampleIsSettled } from "@/lib/orders/steps";
import type { FullOrder } from "@/lib/orders/types";
import { centsToDecimal, toCents } from "@/lib/quote/money";
import { suggestPrice } from "@/lib/quote/price";
import { ActionForm } from "../action-form";
import {
  acceptSample,
  approvePhotos,
  confirmQuote,
  finishOrder,
  goToDeposit,
  markBalance,
  markDeposit,
  sendSample,
  shipOrder,
  skipSample,
  startMaking,
  startSample,
} from "../actions";
import { PriceFields } from "../quote-fields";

function SkipSample({ orderRef }: { orderRef: OrderRef }) {
  return (
    <div className="mt-6 border-t border-line pt-5">
      <ActionForm action={skipSample.bind(null, orderRef)} button="Skip sample" look="outline">
        <Checkbox label="The buyer does not need a sample" name="sure" />
      </ActionForm>
    </div>
  );
}

function ShippingFields({ order }: { order: FullOrder }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Input label="Courier" name="courier" defaultValue={order.courier ?? ""} autoComplete="off" />
      <Input label="Tracking number" name="tracking" defaultValue={order.tracking_number ?? ""} autoComplete="off" />
    </div>
  );
}

export function NextStep({ order }: { order: FullOrder }) {
  const orderRef = { id: order.id, version: order.version };

  if (order.stage === "quote" && !order.quote_approved_at) {
    if (!order.products) return <p>Choose a product below first.</p>;
    const suggested = suggestPrice(order.products.price_tiers, order.quantity);
    const saved = order.unit_price !== null && order.currency === order.products.currency;
    return (
      <ActionForm action={confirmQuote.bind(null, orderRef)} button="Confirm quote" look="act">
        <PriceFields
          key={order.version}
          product={order.products}
          quantity={order.quantity}
          price={saved ? centsToDecimal(toCents(order.unit_price!)) : suggested.ok ? centsToDecimal(suggested.unitCents) : ""}
          delivery={order.delivery_date ?? ""}
          terms={order.payment_terms ?? ""}
          validUntil={order.valid_until ?? ""}
        />
      </ActionForm>
    );
  }

  if (order.stage === "quote") {
    if (sampleIsSettled(order)) {
      return <ActionForm key="deposit" action={goToDeposit.bind(null, orderRef)} button="The buyer accepted, go to deposit" />;
    }
    return (
      <>
        <p className="mb-4">When the buyer accepts the quote, start the sample.</p>
        <ActionForm key="start-sample" action={startSample.bind(null, orderRef)} button="Start sample" />
        <SkipSample orderRef={orderRef} />
      </>
    );
  }

  if (order.stage === "sample") {
    if (order.sample_sent_at) {
      return (
        <>
          <p className="mb-4">
            Sent with {order.sample_courier}
            {order.sample_tracking_number ? `, tracking number ${order.sample_tracking_number}` : ""}.
          </p>
          <ActionForm key="accept" action={acceptSample.bind(null, orderRef)} button="The buyer accepted the sample" />
        </>
      );
    }
    return (
      <>
        <ActionForm key="send" action={sendSample.bind(null, orderRef)} button="Sample sent" look="act">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Courier" name="courier" autoComplete="off" />
            <Input label="Tracking number (optional)" name="tracking" autoComplete="off" />
            <Input label="Arrives on (optional)" name="due" type="date" />
          </div>
        </ActionForm>
        <SkipSample orderRef={orderRef} />
      </>
    );
  }

  if (order.stage === "deposit") {
    return (
      <div className="space-y-6">
        {!order.deposit_received_at && (
          <ActionForm key="deposit-in" action={markDeposit.bind(null, orderRef)} button="Mark deposit as received">
            <Checkbox label="The deposit is in my account" name="sure" />
          </ActionForm>
        )}
        <ActionForm
          key={`make-${Boolean(order.deposit_received_at)}`}
          action={startMaking.bind(null, orderRef)}
          button="Start making"
          look={order.deposit_received_at ? "act" : "outline"}
        />
      </div>
    );
  }

  if (order.stage === "making") {
    const photosWait = order.quality_photo_paths.length > 0 && !order.quality_approved_at;
    const ready = order.quality_approved_at && order.balance_received_at;
    return (
      <div className="space-y-6">
        {order.quality_photo_paths.length === 0 && <p>Add the quality photos below when the goods are ready.</p>}
        {photosWait && (
          <div>
            <p className="mb-4">Look at every photo below. Approve them only if the goods are right.</p>
            <ActionForm key="approve" action={approvePhotos.bind(null, orderRef)} button="Approve photos" look="act" />
          </div>
        )}
        {!order.balance_received_at && (
          <ActionForm key="balance" action={markBalance.bind(null, orderRef)} button="Mark balance as received" look="outline">
            <Checkbox label="The balance is in my account" name="sure" />
          </ActionForm>
        )}
        <div className="border-t border-line pt-5">
          <h3 className="mb-3 font-bold">Ship the order</h3>
          <ActionForm key={`ship-${Boolean(order.quality_approved_at)}-${Boolean(order.balance_received_at)}`} action={shipOrder.bind(null, orderRef)} button="Mark as shipped" look={ready ? "act" : "outline"}>
            <ShippingFields order={order} />
          </ActionForm>
        </div>
      </div>
    );
  }

  if (order.stage === "shipped") {
    return (
      <div className="space-y-6">
        <p>
          Sent with {order.courier}, tracking number {order.tracking_number}.
        </p>
        <ActionForm key="finish" action={finishOrder.bind(null, orderRef)} button="The buyer has the goods" />
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-brand">Change the tracking number</summary>
          <div className="mt-3">
            <ActionForm key="tracking" action={shipOrder.bind(null, orderRef)} button="Save tracking" look="outline">
              <ShippingFields order={order} />
            </ActionForm>
          </div>
        </details>
      </div>
    );
  }
  return <p>This order is finished. There is nothing left to do.</p>;
}
