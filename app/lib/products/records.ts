import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category } from "./details";
import { fileRules } from "./files";

export type Product = {
  id: string;
  name: string;
  category: Category;
  description: string;
  fabric: string | null;
  sizes: string[];
  minimum_order: number | null;
  sample_price: string | null;
  currency: string;
  lead_time_days: number | null;
  certificate_needed: boolean;
  certificate_path: string | null;
  photo_paths: string[];
  is_active: boolean;
  price_tiers: { min_quantity: number; unit_price: string }[];
};

const columns = `id, name, category, description, fabric, sizes, minimum_order, sample_price::text, currency,
  lead_time_days, certificate_needed, certificate_path, photo_paths, is_active,
  price_tiers!price_tiers_product_id_fkey(min_quantity, unit_price::text)`;

const photoSeconds = 10 * 60;

export async function listProducts(supabase: SupabaseClient, workspaceId: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from("products")
    .select(columns)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .order("min_quantity", { referencedTable: "price_tiers" });
  if (error) throw new Error("Could not load the products.");
  return data as unknown as Product[];
}

export async function getProduct(supabase: SupabaseClient, workspaceId: string, id: string): Promise<Product | null> {
  const { data, error } = await supabase
    .from("products")
    .select(columns)
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .order("min_quantity", { referencedTable: "price_tiers" })
    .maybeSingle();
  if (error) throw new Error("Could not load the product.");
  return data as unknown as Product | null;
}

export async function signPhotos(supabase: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data, error } = await supabase.storage.from(fileRules.photo.bucket).createSignedUrls(paths, photoSeconds);
  if (error) {
    console.error("Could not make photo addresses.", error.message);
    return new Map();
  }
  return new Map(data.flatMap(({ path, signedUrl }) => (path && signedUrl ? [[path, signedUrl] as const] : [])));
}
