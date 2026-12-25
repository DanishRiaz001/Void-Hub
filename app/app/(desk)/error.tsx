"use client";

import { Button, ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ErrorState } from "@/components/ui/states";

export default function DeskError({ retry }: { retry: () => void }) {
  return (
    <>
      <PageHeader title="Something went wrong" />
      <ErrorState
        title="This page did not load."
        action={
          <>
            <Button onClick={() => retry()}>Try again</Button>
            <ButtonLink href="/" look="outline">Back to Today</ButtonLink>
          </>
        }
      >
        Check your internet, then try again. If it still fails, wait a few minutes.
      </ErrorState>
    </>
  );
}
