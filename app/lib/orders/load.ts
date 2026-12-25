import "server-only";
import type { requireWorkspace } from "@/lib/workspace";
import type { FullOrder, OrderProduct } from "./types";

type Desk = Pick<Awaited<ReturnType<typeof requireWorkspace>>, "supabase" | "workspace">;

const productFields =
  "id, name, currency, minimum_order, lead_time_days, certificate_needed, certificate_path, price_tiers(min_quantity, unit_price)";
const orderFields = `*, companies!orders_company_same_ws(name, city, country, status), products!orders_product_same_ws(${productFields})`;

export async function loadOrders({ supabase, workspace }: Desk): Promise<FullOrder[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(orderFields)
    .eq("workspace_id", workspace.id)
    .order("created_at", { ascending: false })
    .overrideTypes<FullOrder[], { merge: false }>();
  if (error) throw new Error("Could not load the orders.");
  return data;
}

export async function loadOrder({ supabase, workspace }: Desk, id: string): Promise<FullOrder | null> {
  const { data, error } = await supabase
    .from("orders")
    .select(orderFields)
    .eq("workspace_id", workspace.id)
    .eq("id", id)
    .maybeSingle<FullOrder>();
  if (error) throw new Error("Could not load the order.");
  return data;
}

export async function loadProducts({ supabase, workspace }: Desk): Promise<OrderProduct[]> {
  const { data, error } = await supabase
    .from("products")
    .select(productFields)
    .eq("workspace_id", workspace.id)
    .eq("is_active", true)
    .order("name")
    .overrideTypes<OrderProduct[], { merge: false }>();
  if (error) throw new Error("Could not load the products.");
  return data;
}

export type LeadChoice = { id: string; name: string; status: string };

export async function loadLeads({ supabase, workspace }: Desk): Promise<LeadChoice[]> {
  const { data, error } = await supabase
    .from("companies")
    .select("id, name, status")
    .eq("workspace_id", workspace.id)
    .eq("is_finding", false)
    .neq("status", "stopped")
    .order("name")
    .overrideTypes<LeadChoice[], { merge: false }>();
  if (error) throw new Error("Could not load the leads.");
  return data;
}

export async function loadLead({ supabase, workspace }: Desk, id: string): Promise<LeadChoice | null> {
  const { data, error } = await supabase
    .from("companies")
    .select("id, name, status")
    .eq("workspace_id", workspace.id)
    .eq("id", id)
    .eq("is_finding", false)
    .maybeSingle<LeadChoice>();
  if (error) throw new Error("Could not load the lead.");
  return data;
}
