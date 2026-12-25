import type { ReactNode } from "react";
import { PhoneBar, PhoneTop, SideMenu } from "./menu";

export function DeskShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <a
        href="#content"
        className="fixed top-3 left-3 z-20 flex min-h-12 -translate-y-24 items-center rounded-button bg-white px-5.5 font-semibold text-brand focus:translate-y-0"
      >
        Skip to the page
      </a>
      <PhoneTop />
      <SideMenu />
      <main
        id="content"
        tabIndex={-1}
        className="flex min-w-0 flex-1 flex-col gap-3.5 px-5 pt-1.5 pb-5 md:gap-6 md:px-7 md:pt-9 md:pb-12 lg:px-10"
      >
        {children}
      </main>
      <PhoneBar />
    </div>
  );
}
