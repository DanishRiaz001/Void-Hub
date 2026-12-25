"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { findSocialPages, type SocialState } from "./social-actions";

export function SocialButton({ searchId, working }: { searchId: string; working: boolean }) {
  const [state, setState] = useState<SocialState>({});
  const [pending, start] = useTransition();
  const find = () =>
    start(async () => {
      try {
        setState(await findSocialPages(searchId));
      } catch {
        setState({ error: "This did not work. Check your internet and try again." });
      }
    });
  return (
    <div className="max-md:w-full">
      <Button look="outline" disabled={pending || working} onClick={find} className="max-md:w-full">
        {pending || working ? "Looking for pages" : "Find social pages"}
      </Button>
      <div aria-live="polite">{state.error && <p className="mt-2 font-semibold text-danger">{state.error}</p>}</div>
    </div>
  );
}
