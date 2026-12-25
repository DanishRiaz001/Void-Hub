import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { setting } from "@/lib/settings";
import { cookieOptions } from "@/lib/supabase/cookie-options";

const publicPaths = new Set(["/sign-in"]);

// The stop link must work for everyone. Other methods on the page stay closed, because server actions arrive as a POST to any page.
function isStopLink({ method, nextUrl: { pathname } }: NextRequest) {
  if (/^\/api\/stop\/[^/]+$/.test(pathname)) return true;
  return /^\/stop\/[^/]+$/.test(pathname) && (method === "GET" || method === "HEAD");
}

// The worker checks CRON_SECRET itself. Only this exact address is open.
const isWorker = ({ nextUrl: { pathname } }: NextRequest) => pathname === "/api/worker";

export async function proxy(request: NextRequest) {
  if (isWorker(request)) return NextResponse.next();
  if (isStopLink(request)) {
    return NextResponse.next({
      headers: { "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store" },
    });
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    setting("NEXT_PUBLIC_SUPABASE_URL"),
    setting("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(items, headers) {
          for (const { name, value } of items) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of items) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const isPublic = publicPaths.has(request.nextUrl.pathname);

  if (!signedIn && !isPublic) return redirectTo("/sign-in", request, response);
  if (signedIn && isPublic && request.method === "GET") return redirectTo("/", request, response);
  return response;
}

function redirectTo(path: string, request: NextRequest, from: NextResponse) {
  const redirect = NextResponse.redirect(new URL(path, request.url));
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  redirect.headers.set("Cache-Control", "private, no-store");
  return redirect;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico$).*)"],
};
