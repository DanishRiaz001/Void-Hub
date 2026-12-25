import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, test } from "vitest";
import { cleanUp, newUser, newWorkspace, one, server } from "./helpers";

let owner: SupabaseClient;
let workspace = "";
let suit = "";
let other = "";
let path = "";
const product = async () =>
  (await one("insert into products (workspace_id, name, category, certificate_needed) values ($1, 'Suit', 'motorbike', true) returning id", [workspace])).id as string;

beforeAll(async () => {
  const user = await newUser();
  owner = await user.client();
  workspace = await newWorkspace(user.id);
  [suit, other] = [await product(), await product()];
  path = `${workspace}/${suit}/certificate.pdf`;
});
afterAll(async () => {
  await server.storage.from("certificates").remove([path]);
  await cleanUp();
});

const record = (id: string, value: string | null) => owner.from("products").update({ certificate_path: value }).eq("id", id).select("id");

test("9. a signed-in user cannot record a certificate that has no file", async () => {
  expect((await record(suit, path)).error?.message).toBe("certificate_file_missing");
  const added = await owner.from("products").insert({
    workspace_id: workspace, name: "Glove", category: "motorbike", certificate_needed: true, certificate_path: path,
  });
  expect(added.error?.message).toBe("certificate_file_missing");
});

test("9. a real file is accepted for its own product only", async () => {
  const { error } = await owner.storage.from("certificates").upload(path, Buffer.from("%PDF-1.4 made up"), { contentType: "application/pdf" });
  expect(error).toBeNull();
  expect((await record(suit, path)).data).toEqual([{ id: suit }]);
  expect((await record(other, path)).error?.message).toBe("certificate_file_missing");
  expect((await record(suit, null)).data).toEqual([{ id: suit }]);
});
