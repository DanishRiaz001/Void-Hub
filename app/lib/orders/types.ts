export type Stage = "quote" | "sample" | "deposit" | "making" | "shipped" | "done";

export type Order = {
  id: string;
  company_id: string;
  product_id: string | null;
  quantity: number;
  unit_price: number | null;
  currency: string;
  delivery_date: string | null;
  payment_terms: string | null;
  valid_until: string | null;
  stage: Stage;
  version: number;
  quoted_product_name: string | null;
  quote_approved_at: string | null;
  sample_courier: string | null;
  sample_tracking_number: string | null;
  sample_due_date: string | null;
  sample_sent_at: string | null;
  sample_accepted_at: string | null;
  sample_skipped_at: string | null;
  deposit_received_at: string | null;
  quality_photo_paths: string[];
  quality_approved_at: string | null;
  balance_received_at: string | null;
  courier: string | null;
  tracking_number: string | null;
  created_at: string;
};

export type OrderProduct = {
  id: string;
  name: string;
  currency: string;
  minimum_order: number | null;
  lead_time_days: number | null;
  certificate_needed: boolean;
  certificate_path: string | null;
  price_tiers: { min_quantity: number; unit_price: number }[];
};

export type FullOrder = Order & {
  companies: { name: string; city: string | null; country: string | null; status: string };
  products: OrderProduct | null;
};

export type FormState = { error?: string };

export const lacksCertificate = (product: Pick<OrderProduct, "certificate_needed" | "certificate_path">) =>
  product.certificate_needed && !product.certificate_path;
