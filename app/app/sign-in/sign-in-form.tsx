"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";
import { signIn, type SignInState } from "./actions";

export function SignInForm() {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  return (
    <form action={action} className="space-y-5">
      <Input label="Email" name="email" type="email" autoComplete="username" defaultValue={state.email} required />
      <Input label="Password" name="password" type="password" autoComplete="current-password" required />
      <p role="alert" className="font-semibold text-danger">{state.error}</p>
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Signing in" : "Sign in"}</Button>
    </form>
  );
}
