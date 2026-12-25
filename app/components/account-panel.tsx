import { signOut } from "@/app/sign-in/actions";
import { Button } from "./ui/button";
import { Panel } from "./ui/panel";

export function AccountPanel({ email }: { email: string }) {
  return (
    <Panel title="Your account">
      <form action={signOut} className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0">Signed in as {email}</p>
        <Button type="submit" look="outline">Sign out</Button>
      </form>
    </Panel>
  );
}
