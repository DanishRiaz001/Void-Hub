import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProductRecord } from "@/lib/ai";
import { canBeOffered } from "@/lib/ai/product";
import type { CountryRule, CountryRules } from "./choices";

const productColumns = `id, name, category, description, fabric, sizes, minimum_order, sample_price, currency, lead_time_days,
  certificate_needed, certificate_path, is_active,
  price_tiers!price_tiers_product_id_fkey(min_quantity, unit_price)`;

export async function loadOfferable(db: SupabaseClient, workspaceId: string, productId?: string): Promise<ProductRecord[]> {
  let ask = db.from("products").select(productColumns).eq("workspace_id", workspaceId).eq("is_active", true).order("created_at");
  if (productId) ask = ask.eq("id", productId);
  const { data, error } = await ask.returns<ProductRecord[]>();
  if (error) throw new Error("Could not load the products.");
  return data.filter(canBeOffered);
}

export async function loadCountryRules(db: SupabaseClient): Promise<CountryRules> {
  const { data, error } = await db.from("country_rules").select("country, rule").returns<{ country: string; rule: CountryRule }[]>();
  if (error) throw new Error("Could not load the country rules.");
  return Object.fromEntries(data.map(({ country, rule }) => [country, rule]));
}
