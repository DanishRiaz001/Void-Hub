"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "./actions";

// After the work, the page is loaded again at the address of this message, so the screen never jumps to another one.
export function useAction(href?: string) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [running, setRunning] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);

  function run(name: string, work: () => Promise<ActionResult>) {
    if (busy) return;
    setRunning(name);
    setResult(null);
    startTransition(async () => {
      let answer: ActionResult;
      try {
        answer = await work();
      } catch (error) {
        unstable_rethrow(error);
        answer = { ok: false, text: "That did not work. Check your internet, then try again." };
      }
      startTransition(() => {
        setResult(answer);
        if (href && window.location.pathname + window.location.search !== href) router.replace(href, { scroll: false });
        else router.refresh();
      });
    });
  }

  return { run, busy, running: busy ? running : "", result: busy ? null : result };
}
