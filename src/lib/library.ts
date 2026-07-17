import { convertFileSrc } from "@tauri-apps/api/core";
import { appDataDir, join } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { copyFile, exists, mkdir, readFile, remove, writeFile } from "@tauri-apps/plugin-fs";
import { coverFileNameForBytes, mimeFromCoverBytes } from "./cover";
import { extractEpubMeta } from "./metadata/epub";
import { extractPdfMeta } from "./metadata/pdf";
import { removeBook, upsertBook } from "./store";
import type { BookFormat, BookMeta } from "./types";

function createId() {
  return crypto.randomUUID();
}

function formatFromPath(path: string): BookFormat | null {
  const lower = path.toLowerCase();
  if (lower.endsWith(".epub")) return "epub";
  if (lower.endsWith(".pdf")) return "pdf";
  return null;
}

export async function booksDir(): Promise<string> {
  const root = await appDataDir();
  const dir = await join(root, "books");
  if (!(await exists(dir))) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
}

export async function bookDir(id: string): Promise<string> {
  const root = await booksDir();
  const dir = await join(root, id);
  if (!(await exists(dir))) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
}

export async function bookFilePath(book: BookMeta): Promise<string> {
  const dir = await bookDir(book.id);
  return join(dir, book.fileName);
}

export async function bookFileUrl(book: BookMeta): Promise<string> {
  const path = await bookFilePath(book);
  return convertFileSrc(path);
}

/** Object URL with correct MIME (avoids asset-protocol / wrong extension issues). */
export async function coverUrl(book: BookMeta): Promise<string | undefined> {
  if (!book.coverPath) {
    return undefined;
  }
  const dir = await bookDir(book.id);
  const path = await join(dir, book.coverPath);
  if (!(await exists(path))) {
    return undefined;
  }

  const bytes = await readFile(path);
  const mime = mimeFromCoverBytes(bytes);

  if (!mime) {
    return undefined;
  }

  const blob = new Blob([bytes], { type: mime });
  const objectUrl = URL.createObjectURL(blob);
  return objectUrl;
}

export async function readBookBytes(book: BookMeta): Promise<Uint8Array> {
  const path = await bookFilePath(book);
  return readFile(path);
}

export async function importBook(): Promise<BookMeta | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    filters: [
      {
        name: "Books",
        extensions: ["epub", "pdf"],
      },
    ],
  });

  if (!selected || Array.isArray(selected)) return null;

  const sourcePath = selected;
  const format = formatFromPath(sourcePath);
  if (!format) {
    throw new Error("Unsupported file type. Please choose an .epub or .pdf.");
  }

  const id = createId();
  const dir = await bookDir(id);
  const fileName = format === "epub" ? "book.epub" : "book.pdf";
  const destPath = await join(dir, fileName);

  await copyFile(sourcePath, destPath);

  const bytes = await readFile(destPath);
  const meta = format === "epub" ? await extractEpubMeta(bytes) : await extractPdfMeta(bytes);

  let coverPath: string | undefined;
  if (meta.coverBytes && meta.coverBytes.length > 0) {
    coverPath = coverFileNameForBytes(meta.coverBytes);
    await writeFile(await join(dir, coverPath), meta.coverBytes);
  }

  const book: BookMeta = {
    id,
    title: meta.title || fileNameFromPath(sourcePath),
    author: meta.author || "Unknown author",
    format,
    fileName,
    coverPath,
    pageCount: meta.pageCount,
    addedAt: new Date().toISOString(),
  };

  await upsertBook(book);
  return book;
}

export async function deleteBook(book: BookMeta): Promise<void> {
  const dir = await bookDir(book.id);
  try {
    await remove(dir, { recursive: true });
  } catch {
    // Directory may already be gone; still remove from store.
  }
  await removeBook(book.id);
}

function fileNameFromPath(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  const name = parts[parts.length - 1] ?? "Untitled";
  return name.replace(/\.(epub|pdf)$/i, "") || "Untitled";
}
