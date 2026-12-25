import "server-only";
import { createClient } from "@supabase/supabase-js";
import { setting } from "@/lib/settings";

// Skips row security. Use only after requireWorkspace() or inside the worker, and always filter by workspace_id.
export function createAdminClient() {
  return createClient(setting("NEXT_PUBLIC_SUPABASE_URL"), setting("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
