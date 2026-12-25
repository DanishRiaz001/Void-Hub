import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeskShell } from "@/components/desk-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/fields";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import { leadStatuses, StatusBadge } from "@/components/ui/status-badge";
import { RowLink, Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Parts of the app" };

const columns = [
  { title: "Company and owner", width: "25%" },
  { title: "Email and phone", width: "24%" },
  { title: "Place", width: "16%" },
  { title: "Fit", width: "8%" },
  { title: "Status", width: "12%" },
  { title: "Next step", width: "15%" },
];

const rows = leadStatuses.map((status, index) => ({
  key: status,
  cells: [
    <div key="company">
      <RowLink href="/components">Sample company {index + 1}</RowLink>
      <div className="text-quiet">Sample owner</div>
    </div>,
    <div key="contact">
      <div>{index === 0 ? "a-very-long-sample-address@a-long-company-name.example" : "sample@company.example"}</div>
      <div className="text-quiet">+1 555 0100</div>
    </div>,
    "Sample city, US",
    <strong key="fit">{index + 1}</strong>,
    <StatusBadge key="status" status={status} />,
    "Sample step",
  ],
}));

// Not on .env.example on purpose: only tests and the developer's computer switch this page on.
export default async function ComponentsPage({ searchParams }: PageProps<"/components">) {
  await requireUser();
  if (process.env.SHOW_COMPONENTS_PAGE !== "on") notFound();
  const { tab } = await searchParams;
  const heading = "mt-4 text-heading font-bold";

  return (
    <DeskShell>
      <PageHeader
        above="Sample data only"
        title="Parts of the app"
        description="Every part in one place, for checking the design."
        actions={
          <>
            <Button look="outline">Import a file</Button>
            <Button>Add a lead</Button>
          </>
        }
      />

      <h2 className={heading}>Buttons</h2>
      <Panel>
        <div className="flex flex-wrap gap-3">
          <Button>Main button</Button>
          <Button look="act">Needs you</Button>
          <Button look="outline">Other button</Button>
          <Button disabled>Not ready</Button>
          <ButtonLink href="/components">Main link</ButtonLink>
          <ButtonLink href="/components" look="act">Needs you link</ButtonLink>
          <ButtonLink href="/components" look="outline">Other link</ButtonLink>
        </div>
      </Panel>

      <h2 className={heading}>Tabs</h2>
      <Tabs
        label="Sample tabs"
        items={[
          { href: "/components", label: "To check", selected: tab !== "replies" },
          { href: "/components?tab=replies", label: "Replies", selected: tab === "replies" },
        ]}
      />

      <h2 className={heading}>Panels</h2>
      <div className="grid gap-3.5 md:gap-6 lg:grid-cols-3">
        <Panel title="White panel">For most things.</Panel>
        <Panel title="Yellow panel" tone="act">Only when the owner must act.</Panel>
        <Panel title="Green panel" tone="done">For work that is done.</Panel>
      </div>

      <h2 className={heading}>Form fields</h2>
      <Panel>
        <form className="grid gap-5 lg:grid-cols-2">
          <Input label="Company" name="company" placeholder="Sample company" hint="The name on their website." />
          <Input label="Email" name="email" type="email" defaultValue="not-an-email" error="Enter a full email address." />
          <Select label="Country" name="country" defaultValue="us">
            <option value="us">United States</option>
            <option value="ca">Canada</option>
          </Select>
          <Select label="Product" name="product" error="Pick a product.">
            <option value="">Pick one</option>
          </Select>
          <Textarea label="Your message" name="message" defaultValue="Sample message" hint="Nothing is sent from here." />
          <Textarea label="Reason" name="reason" error="Write a reason." />
          <Checkbox label="Repeat this search every morning" name="repeat" defaultChecked />
          <Checkbox label="The buyer said yes to email" name="permission" error="Tick this box first." />
        </form>
      </Panel>

      <h2 className={heading}>State: loading</h2>
      <Loading />

      <h2 className={heading}>State: empty</h2>
      <EmptyState title="Nothing here yet." action={<ButtonLink href="/components">One clear next step</ButtonLink>}>
        One sentence that says what will show here.
      </EmptyState>

      <h2 className={heading}>State: error</h2>
      <ErrorState title="The list did not load." action={<Button>Try again</Button>}>
        Check your internet, then try again.
      </ErrorState>

      <h2 className={heading}>State: normal</h2>
      <Table caption="Sample leads" columns={columns} rows={rows} />
    </DeskShell>
  );
}
