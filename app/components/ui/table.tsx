import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type TableProps = {
  caption: string;
  columns: { title: string; width?: string }[];
  rows: { key: string; cells: ReactNode[] }[];
};

// In a narrow space each row becomes a block with its own labels, so nothing scrolls sideways.
// The roles are written out because browsers drop table meaning when the display changes.
export function Table({ caption, columns, rows }: TableProps) {
  return (
    <div className="@container relative rounded-panel-phone bg-white md:rounded-panel">
      <table role="table" className="block w-full px-4.5 py-1 @md:px-7 @4xl:px-3 @4xl:py-2 border-separate border-spacing-0 @4xl:table">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup" className="sr-only @4xl:not-sr-only @4xl:table-header-group">
          <tr role="row">
            {columns.map(({ title, width }) => (
              <th
                key={title}
                role="columnheader"
                scope="col"
                style={{ width }}
                className="border-b border-line-strong px-4 py-3 text-left text-label font-semibold text-quiet"
              >
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block @4xl:table-row-group">
          {rows.map(({ key, cells }) => (
            <tr
              key={key}
              role="row"
              className="block space-y-2 border-b border-line py-4 wrap-anywhere last:border-b-0 @4xl:table-row"
            >
              <th role="rowheader" scope="row" className="block text-left font-normal @4xl:table-cell @4xl:border-b @4xl:border-line @4xl:px-4 @4xl:py-3.5 @4xl:align-middle">
                {cells[0]}
              </th>
              {cells.slice(1).map((cell, index) => (
                <td
                  key={columns[index + 1].title}
                  role="cell"
                  className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-baseline gap-3 @md:grid-cols-[7rem_minmax(0,1fr)] @4xl:table-cell @4xl:border-b @4xl:border-line @4xl:px-4 @4xl:py-3.5 @4xl:align-middle"
                >
                  <span aria-hidden="true" className="text-label font-semibold text-quiet @4xl:hidden">
                    {columns[index + 1].title}
                  </span>
                  <div>{cell}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// The padding makes the link 44 px high to touch. The margin gives the space back.
export function RowLink(props: ComponentProps<typeof Link>) {
  return <Link className="-my-2.5 inline-block py-2.5 text-row font-semibold text-brand hover:text-brand-dark" {...props} />;
}
