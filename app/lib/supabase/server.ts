import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { setting } from "@/lib/settings";
import { cookieOptions } from "./cookie-options";

export async function createClient() {
  const store = await cookies();
  return createServerClient(
    setting("NEXT_PUBLIC_SUPABASE_URL"),
    setting("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookieOptions,
      cookies: {
        getAll: () => store.getAll(),
        setAll(items) {
          try {
            for (const { name, value, options } of items) store.set(name, value, options);
          } catch {
            // Pages may not set cookies. proxy.ts refreshes the session instead.
          }
        },
      },
    },
  );
}
