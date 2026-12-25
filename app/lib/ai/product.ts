export interface PriceTier {
  min_quantity: number;
  unit_price: number;
}

/** The columns of the products table that the AI may use, with its price_tiers rows. */
export interface ProductRecord {
  id: string;
  name: string;
  category: "clothing" | "motorbike" | "uniform" | "medical";
  description: string;
  fabric: string | null;
  sizes: string[];
  minimum_order: number | null;
  sample_price: number | null;
  currency: string;
  lead_time_days: number | null;
  certificate_needed: boolean;
  certificate_path: string | null;
  is_active: boolean;
  price_tiers: PriceTier[];
}

export function canBeOffered(product: ProductRecord): boolean {
  return product.is_active && (!product.certificate_needed || Boolean(product.certificate_path));
}

export function productForPrompt(product: ProductRecord) {
  return {
    name: product.name,
    category: product.category,
    description: product.description,
    fabric: product.fabric,
    sizes: product.sizes,
    currency: product.currency,
    unit_prices: product.price_tiers.length
      ? product.price_tiers.map((tier) => ({ from_pieces: tier.min_quantity, price_per_piece: tier.unit_price }))
      : null,
    sample_price: product.sample_price,
    minimum_order_pieces: product.minimum_order,
    lead_time_days: product.lead_time_days,
    has_certificate: Boolean(product.certificate_path),
    made_in: "Pakistan",
  };
}
