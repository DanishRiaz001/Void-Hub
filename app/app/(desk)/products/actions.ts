"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { parseProduct, type FieldErrors, type ProductForm } from "@/lib/products/details";
import { checkFile, fileRules, isOwnPath, matchesEnding, maxPhotos, newFilePath, type FileKind } from "@/lib/products/files";
import { getProduct } from "@/lib/products/records";
import { requireWorkspace } from "@/lib/workspace";

const tryAgain = "Your product was not saved. Wait a minute and try again.";
const reload = "Something on this page is out of date. Reload the page and try again.";

const uploadsSchema = z.object({
  productId: z.uuid(),
  files: z
    .array(z.object({ kind: z.enum(["photo", "certificate"]), type: z.string(), size: z.number().int().positive() }))
    .min(1)
    .max(maxPhotos + 1),
});

export type UploadsResult = { ok: true; uploads: { path: string; url: string }[] } | { ok: false; message: string };

export async function prepareUploads(input: z.input<typeof uploadsSchema>): Promise<UploadsResult> {
  const { supabase, workspace } = await requireWorkspace();
  const parsed = uploadsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: reload };
  const { productId, files } = parsed.data;

  const uploads: { path: string; url: string }[] = [];
  for (const { kind, type, size } of files) {
    const rules = fileRules[kind];
    if (!(rules.types as readonly string[]).includes(type)) return { ok: false, message: `This file ${rules.wrongType}` };
    if (size > rules.maxBytes) return { ok: false, message: `This file ${rules.tooBig}` };
    const path = newFilePath(workspace.id, productId, type);
    const { data, error } = await supabase.storage.from(rules.bucket).createSignedUploadUrl(path);
    if (error) {
      console.error("Could not prepare an upload.", error.message);
      return { ok: false, message: tryAgain };
    }
    uploads.push({ path, url: data.signedUrl });
  }
  return { ok: true, uploads };
}

const saveSchema = z.object({
  productId: z.uuid(),
  isNew: z.boolean(),
  photos: z.array(z.string().max(200)).max(maxPhotos, `Use ${maxPhotos} photos or fewer.`),
  certificate: z.string().max(200).nullable(),
});

export type SaveInput = z.input<typeof saveSchema> & { form: ProductForm };
export type SaveResult = { ok: true } | { ok: false; errors: FieldErrors; refused?: string[] };

export async function saveProduct(input: SaveInput): Promise<SaveResult> {
  const { supabase, workspace } = await requireWorkspace();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: { form: reload } };
  const { productId, isNew, photos, certificate } = parsed.data;
  const product = parseProduct(input.form);
  if (!product.ok) return product;

  const before = isNew ? null : await getProduct(supabase, workspace.id, productId);
  if (!isNew && !before) return { ok: false, errors: { form: "This product was not found. It may have been removed." } };

  const newPhotos = photos.filter((path) => !before?.photo_paths.includes(path));
  if (new Set(photos).size !== photos.length) return { ok: false, errors: { form: reload } };
  const newFiles: [FileKind, string][] = newPhotos.map((path) => ["photo", path]);
  if (certificate && certificate !== before?.certificate_path) newFiles.push(["certificate", certificate]);
  if (newFiles.some(([kind, path]) => !isOwnPath(path, kind, workspace.id, productId))) {
    return { ok: false, errors: { form: reload } };
  }
  for (const [kind, path] of newFiles) {
    const problem = await checkUploaded(supabase, kind, path);
    if (problem) return { ok: false, errors: { [kind === "photo" ? "photos" : kind]: problem }, refused: [path] };
  }

  const { error } = await supabase.rpc("save_product", {
    p_workspace: workspace.id,
    p_product: productId,
    p_is_new: isNew,
    p_details: { ...product.details, certificate_path: certificate, photo_paths: photos },
    p_levels: product.levels,
  });
  if (error) {
    console.error("Could not save a product.", error.code, error.message);
    const alreadySaved = isNew && error.code === "23505";
    return { ok: false, errors: { form: alreadySaved ? "This product is already saved. Open Products to see it." : tryAgain } };
  }

  if (before) {
    await removeFiles(supabase, "photo", before.photo_paths.filter((path) => !photos.includes(path)));
    if (before.certificate_path && before.certificate_path !== certificate) {
      await removeFiles(supabase, "certificate", [before.certificate_path]);
    }
  }
  await remember(workspace.id, isNew ? "Product added" : "Product changed", product.details.name);
  revalidatePath("/products", "layout");
  return { ok: true };
}

export type ShowResult = { error?: string };

export async function setProductShown(id: string, shown: boolean): Promise<ShowResult> {
  const { supabase, workspace } = await requireWorkspace();
  const parsed = z.object({ id: z.uuid(), shown: z.boolean() }).safeParse({ id, shown });
  if (!parsed.success) return { error: reload };
  const { data, error } = await supabase
    .from("products")
    .update({ is_active: parsed.data.shown })
    .eq("workspace_id", workspace.id)
    .eq("id", parsed.data.id)
    .select("name")
    .maybeSingle<{ name: string }>();
  if (error) {
    console.error("Could not hide or show a product.", error.message);
    return { error: "That did not work. Wait a minute and try again." };
  }
  if (!data) return { error: "This product was not found. It may have been removed." };
  await remember(workspace.id, parsed.data.shown ? "Product shown again" : "Product hidden", data.name);
  revalidatePath("/products", "layout");
  return {};
}

async function checkUploaded(supabase: SupabaseClient, kind: FileKind, path: string): Promise<string | null> {
  const storage = supabase.storage.from(fileRules[kind].bucket);
  const { data, error } = await storage.download(path);
  if (error) {
    console.error("Could not check an uploaded file.", error.message);
    return "A file did not arrive. Pick it again, then save.";
  }
  const checked = await checkFile(kind, data);
  if ("type" in checked && matchesEnding(path, checked.type) && data.type === checked.type) return null;
  await removeFiles(supabase, kind, [path]);
  return `A file ${"problem" in checked ? checked.problem : fileRules[kind].wrongType}`;
}

async function removeFiles(supabase: SupabaseClient, kind: FileKind, paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from(fileRules[kind].bucket).remove(paths);
  if (error) console.error("Could not remove old product files.", error.message);
}

async function remember(workspaceId: string, action: string, detail: string) {
  try {
    await logActivity({ workspaceId, action, detail });
  } catch (error) {
    console.error(error);
  }
}
