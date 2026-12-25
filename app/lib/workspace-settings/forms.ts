import { z } from "zod";

export type FormState = {
  done?: string;
  error?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
};

const brackets = /[[\]{}<>]/;
const controls = /[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/;

export const realText = (value: string | null) => Boolean(value?.trim()) && !brackets.test(value!);

const written = (empty: string, longest: number) =>
  z
    .string(empty)
    .transform((text) => text.replace(/\r\n?/g, "\n").trim())
    .pipe(
      z
        .string()
        .min(1, empty)
        .max(longest, `Use ${longest} letters or fewer.`)
        .refine((text) => !brackets.test(text), "Write the real words, with no brackets.")
        .refine((text) => !controls.test(text), "Remove the unusual characters."),
    );

export const senderForm = z.object({
  sender_name: written("Enter the sender name.", 80).refine((text) => !text.includes("\n"), "Use one line."),
  postal_address: written("Enter the postal address.", 300).refine((text) => text.length >= 10, "Enter the full address."),
});

const limitText = "Enter a whole number from 1 to 50.";
export const limitForm = z.object({
  daily_cap: z
    .string(limitText)
    .trim()
    .regex(/^\d{1,3}$/, limitText)
    .transform(Number)
    .pipe(z.number().min(1, limitText).max(50, limitText)),
});

export const modeForm = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("off") }),
  z.object({ mode: z.literal("test") }),
  z.object({ mode: z.literal("live"), word: z.literal("LIVE") }),
]);

export const blockForm = z.object({
  email: z.string("Enter an email.").trim().toLowerCase().pipe(z.email("Enter one full email, like name@shop.com.").max(254)),
});

export const searchForm = z.object({ search: z.string().trim().toLowerCase().max(254).catch("") });

export const searchPattern = (search: string) => `%${search.replaceAll("*", "").replace(/[\\%_]/g, "\\$&")}%`;

export function readForm<T extends z.ZodType>(schema: T, form: FormData) {
  const values = Object.fromEntries(
    [...form].filter((entry): entry is [string, string] => typeof entry[1] === "string" && !entry[0].startsWith("$ACTION")),
  );
  const read = schema.safeParse(values);
  if (read.success) return { ok: true as const, data: read.data as z.output<T> };
  const errors: Record<string, string> = {};
  for (const { path, message } of read.error.issues) errors[String(path[0])] ??= message;
  return { ok: false as const, state: { errors, values } satisfies FormState };
}
