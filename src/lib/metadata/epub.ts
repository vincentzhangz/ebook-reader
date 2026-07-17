import { EpubBook } from "../epub";
import type { ExtractedMeta } from "./pdf";

export async function extractEpubMeta(bytes: Uint8Array): Promise<ExtractedMeta> {
  const book = EpubBook.open(bytes);
  try {
    const title = book.metadata.title || "Untitled EPUB";
    const author = book.metadata.creator || "Unknown author";
    const coverBytes = book.coverBytes();
    return { title, author, coverBytes };
  } finally {
    book.destroy();
  }
}
