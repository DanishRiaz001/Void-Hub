"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { setProductShown, type ShowResult } from "./actions";

export function ShowButton({ id, shown, name }: { id: string; shown: boolean; name: string }) {
  const [state, action, pending] = useActionState<ShowResult>(async () => {
    try {
      return await setProductShown(id, !shown);
    } catch {
      return { error: "That did not work. Check your internet and try again." };
    }
  }, {});
  return (
    <form action={action}>
      <Button type="submit" look="outline" className="w-full" disabled={pending}>
        {shown ? "Hide product" : "Show again"}
        <span className="sr-only">: {name}</span>
      </Button>
      <p role="alert" className="font-semibold text-danger">{state.error}</p>
    </form>
  );
}
