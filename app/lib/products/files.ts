export const fileRules = {
  photo: {
    bucket: "product-photos",
    maxBytes: 10 * 1024 * 1024,
    types: ["image/jpeg", "image/png", "image/webp"],
    wrongType: "is not a photo we can use. Pick a JPG, PNG or WebP file.",
    tooBig: "is too big. Pick a photo of 10 MB or less.",
  },
  certificate: {
    bucket: "certificates",
    maxBytes: 20 * 1024 * 1024,
    types: ["application/pdf", "image/jpeg", "image/png"],
    wrongType: "is not a certificate file we can use. Pick a PDF, JPG or PNG file.",
    tooBig: "is too big. Pick a file of 20 MB or less.",
  },
} as const;
export type FileKind = keyof typeof fileRules;

export const maxPhotos = 8;

const endings: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export function typeFromContent(bytes: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

export async function checkFile(kind: FileKind, file: Blob): Promise<{ type: string } | { problem: string }> {
  const rules = fileRules[kind];
  if (file.size === 0) return { problem: "is empty. Pick another file." };
  if (file.size > rules.maxBytes) return { problem: rules.tooBig };
  const type = typeFromContent(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (!type || !(rules.types as readonly string[]).includes(type)) return { problem: rules.wrongType };
  return { type };
}

export const newFilePath = (workspaceId: string, productId: string, type: string) =>
  `${workspaceId}/${productId}/${crypto.randomUUID()}.${endings[type]}`;

export function isOwnPath(path: string, kind: FileKind, workspaceId: string, productId: string): boolean {
  const start = `${workspaceId}/${productId}/`;
  if (!path.startsWith(start)) return false;
  const [, ending] = /^[0-9a-f-]{36}\.([a-z]+)$/.exec(path.slice(start.length)) ?? [];
  return fileRules[kind].types.some((type) => endings[type] === ending);
}

export const matchesEnding = (path: string, type: string) => path.endsWith(`.${endings[type]}`);
