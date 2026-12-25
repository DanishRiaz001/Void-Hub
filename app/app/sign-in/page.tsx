import type { Metadata } from "next";
import { Panel } from "@/components/ui/panel";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-5">
      <div className="w-full max-w-md">
        <Panel>
          <h1 className="mb-6 text-title-phone font-bold">Sign in to VOID HUB</h1>
          <SignInForm />
        </Panel>
      </div>
    </main>
  );
}
