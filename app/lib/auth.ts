import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type SignedInUser = { id: string; email: string };

// Call this in every page, action and route that touches private data.
export const requireUser = cache(async (): Promise<SignedInUser> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/sign-in");
  return { id: data.claims.sub, email: data.claims.email ?? "" };
});
