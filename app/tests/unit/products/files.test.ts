import { describe, expect, test } from "vitest";
import { checkFile, isOwnPath, newFilePath, typeFromContent } from "@/lib/products/files";
import { showLevel, showPieces, showPrice, showSample } from "@/lib/products/show";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);
const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0);
const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

describe("file type by content", () => {
  test("knows the four types", () => {
    expect(typeFromContent(jpeg)).toBe("image/jpeg");
    expect(typeFromContent(png)).toBe("image/png");
    expect(typeFromContent(text("RIFF1234WEBPVP8 "))).toBe("image/webp");
    expect(typeFromContent(text("%PDF-1.7"))).toBe("application/pdf");
  });
  test.each(["<svg xmlns='http://www.w3.org/2000/svg'>", "<!doctype html>", "GIF89a", "RIFF1234WAVE", ""])("refuses %s", (value) => {
    expect(typeFromContent(text(value))).toBeNull();
  });
});

describe("file checks", () => {
  test("a false name or type does not help", async () => {
    expect(await checkFile("photo", new File(["<svg/>"], "a.png", { type: "image/png" }))).toHaveProperty("problem");
  });
  test("a PDF is a certificate but not a photo, and WebP the other way round", async () => {
    const pdf = new Blob(["%PDF-1.7"]);
    const webp = new Blob(["RIFF1234WEBP"]);
    expect(await checkFile("certificate", pdf)).toEqual({ type: "application/pdf" });
    expect(await checkFile("photo", pdf)).toHaveProperty("problem");
    expect(await checkFile("photo", webp)).toEqual({ type: "image/webp" });
    expect(await checkFile("certificate", webp)).toHaveProperty("problem");
  });
  test("an empty or too big file is refused", async () => {
    const limit = 10 * 1024 * 1024;
    expect(await checkFile("photo", new Blob([]))).toEqual({ problem: "is empty. Pick another file." });
    expect(await checkFile("photo", new Blob([png, new Uint8Array(limit - png.length)]))).toEqual({ type: "image/png" });
    expect(await checkFile("photo", new Blob([png, new Uint8Array(limit)]))).toHaveProperty("problem");
  });
});

describe("file paths", () => {
  const [workspace, product] = [crypto.randomUUID(), crypto.randomUUID()];
  test("a new path belongs to its product only", () => {
    const path = newFilePath(workspace, product, "image/png");
    expect(isOwnPath(path, "photo", workspace, product)).toBe(true);
    expect(isOwnPath(path, "photo", crypto.randomUUID(), product)).toBe(false);
    expect(isOwnPath(path, "photo", workspace, crypto.randomUUID())).toBe(false);
    expect(isOwnPath(newFilePath(workspace, product, "application/pdf"), "photo", workspace, product)).toBe(false);
  });
  test.each(["../x.png", "a.png", `${"0".repeat(36)}.svg`, `${"0".repeat(36)}.png/../a`])("refuses %s", (name) => {
    expect(isOwnPath(`${workspace}/${product}/${name}`, "photo", workspace, product)).toBe(false);
  });
});

test("values are shown in plain words", () => {
  expect(showPrice(null, "USD")).toBe("Not set");
  expect(showPrice("1234.50", "USD")).toBe("USD 1,234.50");
  expect(showSample("0.00", "USD")).toBe("Free");
  expect(showPieces(null)).toBe("Not set");
  expect(showPieces(1)).toBe("1 piece");
  expect(showPieces(1500)).toBe("1,500 pieces");
  expect(showLevel({ min_quantity: 50, unit_price: "18.29" }, "USD")).toEqual({ from: "50+", price: "USD 18.29" });
});
