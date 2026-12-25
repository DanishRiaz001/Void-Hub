import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { readStop, type StopState } from "@/lib/stop";

export const metadata: Metadata = {
  title: { absolute: "Stop emails" },
  description: "Stop emails from us.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const words: Record<StopState, { title: string; text: string }> = {
  open: { title: "Stop our emails?", text: "Press the button and we will not email you again." },
  stopped: { title: "Done", text: "We will not email you again. You can close this page." },
  gone: {
    title: "We do not have your details any more",
    text: "There is nothing left to stop. If another email from us arrives, press the link in that email or reply with the word stop.",
  },
  refused: {
    title: "This link does not work",
    text: "Open the link in our email again, or reply to the email with the word stop.",
  },
};

export default async function StopPage({ params, searchParams }: PageProps<"/stop/[token]">) {
  const { token } = await params;
  const failed = (await searchParams).failed === "1";
  let state: StopState;
  try {
    state = await readStop(token);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "The stop page failed.");
    state = "open";
  }
  const { title, text } = words[state];
  return (
    <main className="flex min-h-dvh items-center justify-center p-5">
      <div className="w-full max-w-md">
        <Panel>
          <h1 className="mb-3 text-title-phone font-bold">{title}</h1>
          <p>{text}</p>
          {state === "open" && (
            <form method="post" action={`/api/stop/${encodeURIComponent(token)}?from=page`} className="mt-6">
              {failed && (
                <p role="alert" className="mb-4 font-semibold text-danger">
                  That did not work. Press the button again, or reply to the email with the word stop.
                </p>
              )}
              <Button type="submit" className="w-full">Stop emails</Button>
            </form>
          )}
        </Panel>
      </div>
    </main>
  );
}
