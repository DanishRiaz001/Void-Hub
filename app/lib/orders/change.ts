import "server-only";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activity";
import type { requireWorkspace } from "@/lib/workspace";
import { orderRef } from "./forms";
import { plainError } from "./problems";
import type { FormState, Order } from "./types";

type Desk = Pick<Awaited<ReturnType<typeof requireWorkspace>>, "supabase" | "workspace">;
export type OrderRef = { id: string; version: number };

export const savedWithoutHistory = "This was saved, but it could not be added to the history.";

export async function record(desk: Desk, companyId: string, action: string, detail: string): Promise<FormState> {
  try {
    await logActivity({ workspaceId: desk.workspace.id, companyId, action, detail });
    return {};
  } catch {
    return { error: savedWithoutHistory };
  }
}

export async function changeOrder(
  desk: Desk,
  ref: OrderRef,
  update: Partial<Order>,
  history: { action: string; detail: (order: Order) => string },
): Promise<{ order: Order | null } & FormState> {
  const checked = orderRef.safeParse(ref);
  if (!checked.success) return { order: null, error: "This order was not found." };
  const { data, error } = await desk.supabase
    .from("orders")
    .update(update)
    .eq("workspace_id", desk.workspace.id)
    .eq("id", checked.data.id)
    .eq("version", checked.data.version)
    .select("*")
    .maybeSingle<Order>();
  revalidatePath("/orders");
  revalidatePath(`/orders/${checked.data.id}`);
  if (error) return { order: null, error: plainError(error) };
  if (!data) {
    return { order: null, error: "This order was changed a moment ago. You now see the newest version. Check it and try again." };
  }
  return { order: data, ...(await record(desk, data.company_id, history.action, history.detail(data))) };
}

export async function moveCompany(desk: Desk, companyId: string, to: "sample" | "won"): Promise<FormState> {
  const from = to === "sample" ? ["new", "contacted", "replied", "lost"] : ["new", "contacted", "replied", "sample", "lost"];
  const { error } = await desk.supabase
    .from("companies")
    .update({ status: to })
    .eq("workspace_id", desk.workspace.id)
    .eq("id", companyId)
    .in("status", from);
  return error ? { error: "The order was saved, but the lead's status did not change. Change it in Leads." } : {};
}
