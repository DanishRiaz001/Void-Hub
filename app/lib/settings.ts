export const requiredSettings = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "STOP_LINK_SECRET",
] as const;

export type RequiredSetting = (typeof requiredSettings)[number];

// Every stop link already sent uses the secret that was set when it was made. A short one is easy to guess.
const minLength: Partial<Record<RequiredSetting, number>> = { STOP_LINK_SECRET: 32 };

// process.env[name] is deliberate: process.env.NEXT_PUBLIC_X would be frozen into the build.
export function setting(name: RequiredSetting): string {
  const value = process.env[name]?.trim();
  if (!value || value.length < (minLength[name] ?? 0)) throw new Error(`Missing setting: ${name}`);
  return value;
}

export function missingSettings(): string[] {
  return requiredSettings.filter((name) => (process.env[name]?.trim().length ?? 0) < (minLength[name] ?? 1));
}
