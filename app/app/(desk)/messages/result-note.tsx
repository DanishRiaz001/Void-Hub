"use client";

import { useEffect, useRef } from "react";
import type { ActionResult } from "./actions";

export function ResultNote({ result }: { result: ActionResult | null }) {
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    // The button that was pressed may be gone, so the keyboard continues from here.
    if (result && (!document.activeElement || document.activeElement === document.body)) note.current?.focus();
  }, [result]);
  return (
    <div role="status">
      {result && (
        <p ref={note} tabIndex={-1} className={`font-semibold ${result.ok ? "text-brand-dark" : "text-danger"}`}>
          {result.text}
        </p>
      )}
    </div>
  );
}
