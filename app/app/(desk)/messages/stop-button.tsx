"use client";

import { Button } from "@/components/ui/button";
import { stopAllSending } from "./actions";
import { ResultNote } from "./result-note";
import { useAction } from "./use-action";

export function StopButton({ on }: { on: boolean }) {
  const { run, busy, result } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {on && (
        <Button look="outline" disabled={busy} onClick={() => run("stop", stopAllSending)}>
          {busy ? "Stopping" : "Stop all sending"}
        </Button>
      )}
      <ResultNote result={result} />
    </div>
  );
}
