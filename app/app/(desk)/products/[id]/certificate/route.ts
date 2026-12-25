import { z } from "zod";
import { fileRules } from "@/lib/products/files";
import { getProduct } from "@/lib/products/records";
import { requireWorkspace } from "@/lib/workspace";

const plain = (text: string, status: number) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

export async function GET(_request: Request, { params }: RouteContext<"/products/[id]/certificate">) {
  const { supabase, workspace } = await requireWorkspace();
  const { id } = await params;
  const product = z.uuid().safeParse(id).success ? await getProduct(supabase, workspace.id, id) : null;
  if (!product?.certificate_path) return plain("There is no certificate at this address.", 404);
  const { data, error } = await supabase.storage.from(fileRules.certificate.bucket).createSignedUrl(product.certificate_path, 60);
  if (error) return plain("The certificate did not open. Wait a minute and try again.", 502);
  return new Response(null, {
    status: 307,
    headers: { Location: data.signedUrl, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
