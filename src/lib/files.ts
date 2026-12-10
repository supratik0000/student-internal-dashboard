import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { uploadDirSetting } from "@/lib/env";

export type FileKind = (typeof s.fileKind.enumValues)[number];

// Thrown with a message that is safe to show on screen.
export class UploadError extends Error {}

const MB = 1024 * 1024;
const IMAGES = ["image/png", "image/jpeg", "image/webp"];
const PDF = "application/pdf";
const OFFICE: Record<string, string> = {
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const RULES: Record<FileKind, { maxBytes: number; types: string[]; label: string }> = {
  photo: { maxBytes: 2 * MB, types: IMAGES, label: "a PNG, JPG or WebP image up to 2 MB" },
  logo: { maxBytes: 2 * MB, types: IMAGES, label: "a PNG, JPG or WebP image up to 2 MB" },
  resume: { maxBytes: 5 * MB, types: [PDF, OFFICE[".docx"]], label: "a PDF or Word file up to 5 MB" },
  study_material: {
    maxBytes: 10 * MB,
    types: [PDF, ...IMAGES, ...Object.values(OFFICE)],
    label: "a PDF, Word, Excel, PowerPoint or image file up to 10 MB",
  },
  ebook: { maxBytes: 10 * MB, types: [PDF], label: "a PDF file up to 10 MB" },
  question_paper: { maxBytes: 10 * MB, types: [PDF, ...IMAGES], label: "a PDF or image file up to 10 MB" },
  // Phone photos are shrunk in the browser before upload, so a page is usually well under 1 MB.
  answer_sheet: { maxBytes: 10 * MB, types: [PDF, ...IMAGES], label: "a photo or PDF up to 10 MB" },
  webcam: { maxBytes: MB / 2, types: IMAGES, label: "a small camera photo" },
};

const EXTENSIONS: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  [PDF]: ".pdf",
  [OFFICE[".docx"]]: ".docx",
  [OFFICE[".xlsx"]]: ".xlsx",
  [OFFICE[".pptx"]]: ".pptx",
};

// Uploads live outside the app's code. The turbopackIgnore comments in the paths below stop
// the build from copying the whole project into the server output to cover these paths.
function uploadRoot() {
  return uploadDirSetting() ?? path.join(process.cwd(), "uploads");
}

// Works out the real type from the file's first bytes, so a renamed file can't pass.
function detectType(bytes: Buffer, fileName: string): string | null {
  const hex = bytes.subarray(0, 12).toString("hex");
  if (hex.startsWith("89504e470d0a1a0a")) return "image/png";
  if (hex.startsWith("ffd8ff")) return "image/jpeg";
  if (hex.startsWith("52494646") && hex.slice(16, 24) === "57454250") return "image/webp";
  if (hex.startsWith("25504446")) return PDF;
  // Word, Excel and PowerPoint files are zip archives.
  if (hex.startsWith("504b0304")) return OFFICE[path.extname(fileName).toLowerCase()] ?? null;
  return null;
}

// Validates and stores an upload, and returns its URL (/files/<id>).
export async function saveUpload(
  file: File,
  kind: FileKind,
  opts: { uploadedBy: string; ownerUserId?: string },
): Promise<string> {
  const rule = RULES[kind];
  if (!file.size) throw new UploadError("That file is empty.");
  if (file.size > rule.maxBytes) throw new UploadError(`Please choose ${rule.label}.`);

  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = detectType(bytes, file.name);
  if (!mimeType || !rule.types.includes(mimeType)) throw new UploadError(`Please choose ${rule.label}.`);

  const id = randomUUID();
  const storageKey = `${id}${EXTENSIONS[mimeType]}`;
  await mkdir(uploadRoot(), { recursive: true });
  await writeFile(path.join(/*turbopackIgnore: true*/ uploadRoot(), storageKey), bytes);

  await db.insert(s.uploadedFiles).values({
    id,
    kind,
    originalName: file.name.slice(0, 200),
    mimeType,
    sizeBytes: file.size,
    storageKey,
    ownerUserId: opts.ownerUserId ?? null,
    uploadedBy: opts.uploadedBy,
  });
  return `/files/${id}`;
}

export function fileIdFromUrl(url: string | null | undefined) {
  const match = /^\/files\/([0-9a-f-]{36})$/.exec(url ?? "");
  return match?.[1] ?? null;
}

export async function getUploadedFile(id: string) {
  const [row] = await db.select().from(s.uploadedFiles).where(eq(s.uploadedFiles.id, id)).limit(1);
  return row ?? null;
}

export async function readUpload(storageKey: string) {
  return readFile(path.join(/*turbopackIgnore: true*/ uploadRoot(), path.basename(storageKey)));
}

// Removes a stored file. Safe to call with an empty value or an outside link.
export async function deleteUpload(url: string | null | undefined) {
  const id = fileIdFromUrl(url);
  if (!id) return;
  const row = await getUploadedFile(id);
  if (!row) return;
  await db.delete(s.uploadedFiles).where(eq(s.uploadedFiles.id, id));
  await unlink(path.join(/*turbopackIgnore: true*/ uploadRoot(), path.basename(row.storageKey))).catch(() => {});
}

// Removes several stored files by id, such as the answer pages of a deleted test.
export async function deleteUploadsById(ids: string[]) {
  if (!ids.length) return;
  const rows = await db.delete(s.uploadedFiles).where(inArray(s.uploadedFiles.id, ids)).returning({ key: s.uploadedFiles.storageKey });
  await Promise.all(rows.map((r) => unlink(path.join(/*turbopackIgnore: true*/ uploadRoot(), path.basename(r.key))).catch(() => {})));
}
