import type { Metadata } from "next";
import { DeskShell } from "@/components/desk-shell";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <DeskShell>
      <PageHeader title="Page not found" />
      <EmptyState title="There is nothing at this address." action={<ButtonLink href="/">Back to Today</ButtonLink>}>
        Check the address for a typing mistake, or pick a page from the menu.
      </EmptyState>
    </DeskShell>
  );
}
