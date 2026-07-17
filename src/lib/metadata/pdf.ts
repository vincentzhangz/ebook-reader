export interface ExtractedMeta {
  title: string;
  author: string;
  coverBytes?: Uint8Array;
  pageCount?: number;
}

function arrayBufferFrom(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function extractPdfMeta(bytes: Uint8Array): Promise<ExtractedMeta> {
  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
  // Vite worker import
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  GlobalWorkerOptions.workerSrc = worker.default;

  const doc = await getDocument({ data: arrayBufferFrom(bytes) }).promise;
  const meta = await doc.getMetadata().catch(() => null);
  const info = (meta?.info ?? {}) as Record<string, unknown>;

  const title = (typeof info.Title === "string" && info.Title.trim()) || "Untitled PDF";
  const author = (typeof info.Author === "string" && info.Author.trim()) || "Unknown author";

  let coverBytes: Uint8Array | undefined;
  try {
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 240 / viewport.width);
    const scaled = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(scaled.width);
    canvas.height = Math.ceil(scaled.height);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      await page.render({ canvasContext: ctx, viewport: scaled, canvas }).promise;
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85),
      );
      if (blob) {
        coverBytes = new Uint8Array(await blob.arrayBuffer());
      }
    }
  } catch {
    // Cover is optional.
  }

  const pageCount = doc.numPages;
  await doc.cleanup();

  return { title, author, coverBytes, pageCount };
}
