import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/states";
import { RowLink, Table } from "@/components/ui/table";
import { hasWorkspace } from "@/lib/leads/records";
import { loadOrders } from "@/lib/orders/load";
import { orderText, today } from "@/lib/orders/show";
import { progressOf } from "@/lib/orders/steps";
import { requireWorkspace } from "@/lib/workspace";
import { ProgressBar } from "./progress";

export const metadata: Metadata = { title: "Orders" };

const columns = [
  { title: "Buyer and order", width: "28%" },
  { title: "Progress", width: "28%" },
  { title: "Waiting for", width: "25%" },
  { title: "Do next", width: "19%" },
];

const checks = [
  ["Deposit first", "Making starts only when you mark the deposit as received."],
  ["Quality photos", "Shipping stays locked until you add and approve them."],
  ["Balance before shipping", "Shipping stays locked until you mark the balance as received."],
];

export default async function OrdersPage() {
  if (!(await hasWorkspace())) {
    return (
      <>
        <PageHeader title="Orders" />
        <EmptyState title="No workspace yet." action={<ButtonLink href="/">Back to Today</ButtonLink>}>Your account is not linked to a workspace, so there is nothing to show.</EmptyState>
      </>
    );
  }
  const orders = await loadOrders(await requireWorkspace());
  const day = today();
  const open = orders.filter(({ stage }) => stage !== "done");
  const finished = orders.filter(({ stage }) => stage === "done");
  return (
    <>
      <PageHeader
        title="Orders"
        description="From quote to delivery. Yellow means it is waiting for you."
        actions={orders.length > 0 && <ButtonLink href="/orders/new">New quote</ButtonLink>}
      />
      {orders.length === 0 ? (
        <EmptyState title="No orders yet." action={<ButtonLink href="/orders/new">New quote</ButtonLink>}>
          An order starts with a quote. Make one when a buyer asks for a price.
        </EmptyState>
      ) : (
        <Table
          caption="Orders"
          columns={columns}
          rows={[...open, ...finished].map((order) => {
            const progress = progressOf(order, day);
            const href = `/orders/${order.id}`;
            return {
              key: order.id,
              cells: [
                <div key="buyer">
                  <RowLink href={href}>{order.companies.name}</RowLink>
                  <p className="text-quiet">
                    {orderText(order.quantity, order.quoted_product_name ?? order.products?.name)}
                  </p>
                </div>,
                <ProgressBar key="progress" progress={progress} />,
                progress.waitingFor,
                <ButtonLink
                  key="next"
                  href={href}
                  look={progress.ownerMustAct ? "act" : "outline"}
                  aria-label={`${progress.next}, ${order.companies.name}`}
                  className="w-full px-3!"
                >
                  {progress.next}
                </ButtonLink>,
              ],
            };
          })}
        />
      )}
      <Panel title="Safety checks on every order">
        <dl className="grid gap-x-10 gap-y-4 sm:grid-cols-3">
          {checks.map(([title, text]) => (
            <div key={title}>
              <dt className="font-bold">{title}</dt>
              <dd className="text-quiet">{text}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}
