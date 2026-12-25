export function fakesAreOn(): boolean {
  if (process.env.USE_FAKES?.trim() !== "true") return false;
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("USE_FAKES is not allowed on the live website. Remove it from the live settings.");
  }
  return true;
}
