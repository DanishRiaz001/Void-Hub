import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { countries } from "@/lib/leads/countries";
import { requireWorkspace } from "@/lib/workspace";
import { LeadForm } from "../_components/form-parts";
import { addLead } from "../actions";

export const metadata: Metadata = { title: "Add a lead" };

export default async function NewLeadPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader title="Add a lead" description="Use business details only. Leave a box empty if you do not know." />
      <LeadForm action={addLead} parts="lead" saveLabel="Save lead" backHref="/leads" countries={countries} />
    </>
  );
}
