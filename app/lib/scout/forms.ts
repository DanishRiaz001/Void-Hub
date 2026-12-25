import { z } from "zod";

const limitText = "Enter a whole number from 0 to 100.";

export const allowanceForm = z.object({
  daily_searches: z
    .string(limitText)
    .trim()
    .regex(/^\d{1,3}$/, limitText)
    .transform(Number)
    .pipe(z.number().max(100, limitText)),
});
