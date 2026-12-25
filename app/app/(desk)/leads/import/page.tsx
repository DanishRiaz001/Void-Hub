import type { Metadata } from "next";
import { Button, ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireWorkspace } from "@/lib/workspace";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import leads" };

export default async function ImportPage() {
  const { workspace } = await requireWorkspace();
  return (
    <>
      <PageHeader
        title="Import leads"
        description={`Bring in a CSV file, such as the export from the old app. You see everything first. Leads are saved to ${workspace.name}.`}
        actions={
          <>
            <ButtonLink href="/leads" look="outline">Back to leads</ButtonLink>
            <form action="/leads/import/export">
              <Button type="submit" look="outline">Export all leads</Button>
            </form>
          </>
        }
      />
      <ImportForm />
    </>
  );
}
