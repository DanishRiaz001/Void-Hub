"use client";

import { useState } from "react";
import { Input, Select, Textarea } from "@/components/ui/fields";
import { showCount } from "@/lib/orders/show";
import { lacksCertificate, type OrderProduct } from "@/lib/orders/types";
import { formatMoney, isQuantity, toCents, totalCents } from "@/lib/quote/money";
import { suggestPrice } from "@/lib/quote/price";

function Suggestion({ product, quantity }: { product: OrderProduct; quantity: number }) {
  const suggested = suggestPrice(product.price_tiers, quantity);
  const small = product.minimum_order !== null && isQuantity(quantity) && quantity < product.minimum_order;
  return (
    <div role="status" className="rounded-button bg-page px-4 py-3">
      {suggested.ok ? (
        <>
          <p className="font-semibold">
            Suggested price: {formatMoney(suggested.unitCents, product.currency)} each
          </p>
          <p className="text-quiet">
            Your price for {showCount(suggested.levelQuantity)} pieces or more. Total{" "}
            {formatMoney(suggested.totalCents, product.currency)}.
          </p>
        </>
      ) : (
        <p>{suggested.message}</p>
      )}
      {small && (
        <p className="mt-1 text-quiet">The minimum order for this product is {showCount(product.minimum_order!)} pieces.</p>
      )}
    </div>
  );
}

type ProductFieldsProps = { products: OrderProduct[]; productId?: string; quantity?: number };

export function ProductFields({ products, productId = "", quantity }: ProductFieldsProps) {
  const [chosen, setChosen] = useState(products.some(({ id }) => id === productId) ? productId : "");
  const [amount, setAmount] = useState(quantity ? String(quantity) : "");
  const product = products.find(({ id }) => id === chosen);
  return (
    <>
      <Select label="Product" name="product" value={chosen} onChange={(event) => setChosen(event.target.value)} required>
        <option value="">Choose a product</option>
        {products.map((item) => (
          <option key={item.id} value={item.id} disabled={lacksCertificate(item)}>
            {item.name}
            {lacksCertificate(item) ? " (needs a certificate)" : ""}
          </option>
        ))}
      </Select>
      <Input
        label="Quantity"
        name="quantity"
        inputMode="numeric"
        autoComplete="off"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        required
      />
      {product && /^\d{1,7}$/.test(amount.trim()) && <Suggestion product={product} quantity={Number(amount)} />}
    </>
  );
}

type PriceFieldsProps = {
  product: OrderProduct;
  quantity: number;
  price: string;
  delivery: string;
  terms: string;
  validUntil: string;
};

function exactTotal(price: string, quantity: number, currency: string) {
  try {
    return formatMoney(totalCents(toCents(price), quantity), currency);
  } catch {
    return null;
  }
}

export function PriceFields({ product, quantity, price, delivery, terms, validUntil }: PriceFieldsProps) {
  const [amount, setAmount] = useState(price);
  const total = exactTotal(amount, quantity, product.currency);
  return (
    <>
      <Suggestion product={product} quantity={quantity} />
      <input type="hidden" name="currency" value={product.currency} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={`Price for one piece (${product.currency})`}
          name="price"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          hint={total ? `Total for ${showCount(quantity)}: ${total}` : "Write it like 18 or 18.50."}
          required
        />
        <Input
          label="Delivery date"
          name="delivery"
          type="date"
          defaultValue={delivery}
          hint={product.lead_time_days ? `Making takes ${product.lead_time_days} days.` : undefined}
          required
        />
      </div>
      <Textarea
        label="Payment terms"
        name="terms"
        defaultValue={terms}
        maxLength={500}
        hint="Write your own terms. The PDF needs them."
        style={{ minHeight: 96 }}
      />
      <Input
        label="Valid until"
        name="validUntil"
        type="date"
        defaultValue={validUntil}
        hint="The last day the buyer can accept. The PDF needs it."
      />
    </>
  );
}
