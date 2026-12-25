import { DeskShell } from "@/components/desk-shell";

export default function DeskLayout({ children }: LayoutProps<"/">) {
  return <DeskShell>{children}</DeskShell>;
}
