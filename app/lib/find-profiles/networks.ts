export const networks = ["instagram", "facebook", "linkedin"] as const;
export type Network = (typeof networks)[number];
export const networkNames: Record<Network, string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn" };
