import { stop, type StopState } from "@/lib/stop";

const safeHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const answers: Record<Exclude<StopState, "open">, [number, string]> = {
  stopped: [200, "Done. We will not email you again."],
  gone: [200, "We do not have your details any more."],
  refused: [400, "This link does not work. Reply to the email with the word stop."],
};

// A mail program posts here directly and expects a plain answer. The button on the stop page adds ?from=page.
export async function POST(request: Request, { params }: RouteContext<"/api/stop/[token]">) {
  const { token } = await params;
  let state: keyof typeof answers | "failed";
  try {
    state = await stop(token);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "The stop link failed.");
    state = "failed";
  }

  if (new URL(request.url).searchParams.get("from") === "page") {
    const location = `/stop/${encodeURIComponent(token)}${state === "failed" ? "?failed=1" : ""}`;
    return new Response(null, { status: 303, headers: { ...safeHeaders, Location: location } });
  }
  const [status, text] = state === "failed" ? [500, "This did not work. Try again in a minute."] : answers[state];
  return new Response(text, { status, headers: { ...safeHeaders, "Content-Type": "text/plain; charset=utf-8" } });
}
