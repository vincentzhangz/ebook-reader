import type { BookProgress, PageSource, TocItem } from "../types";

function arrayBufferFrom(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

const WINDOW_RADIUS = 3;

export class PdfPageSource implements PageSource {
  readonly toc?: TocItem[];
  private doc: import("pdfjs-dist").PDFDocumentProxy;
  private width: number;
  private height: number;
  private cache = new Map<number, HTMLCanvasElement>();
  private inflight = new Map<number, Promise<HTMLCanvasElement>>();
  private destroyed = false;

  private constructor(doc: import("pdfjs-dist").PDFDocumentProxy, width: number, height: number) {
    this.doc = doc;
    this.width = width;
    this.height = height;
  }

  static async create(bytes: Uint8Array, width: number, height: number): Promise<PdfPageSource> {
    const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    GlobalWorkerOptions.workerSrc = worker.default;

    const doc = await getDocument({ data: arrayBufferFrom(bytes) }).promise;
    return new PdfPageSource(doc, width, height);
  }

  get pageCount() {
    return this.doc.numPages;
  }

  async prepare(centerIndex: number): Promise<void> {
    if (this.destroyed) return;
    const start = Math.max(0, centerIndex - WINDOW_RADIUS);
    const end = Math.min(this.pageCount - 1, centerIndex + WINDOW_RADIUS);

    const needed = new Set<number>();
    const tasks: Promise<unknown>[] = [];
    for (let i = start; i <= end; i++) {
      needed.add(i);
      tasks.push(this.renderPage(i));
    }
    await Promise.all(tasks);

    // LRU-ish: evict pages outside the window
    for (const key of this.cache.keys()) {
      if (!needed.has(key)) {
        this.cache.delete(key);
      }
    }
  }

  getPageElement(index: number): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "pdf-page";
    wrapper.style.width = "100%";
    wrapper.style.height = "100%";
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";
    wrapper.style.justifyContent = "center";
    wrapper.style.background = "#faf9f6";
    wrapper.style.overflow = "hidden";

    const cached = this.cache.get(index);
    if (cached) {
      const canvas = cloneCanvas(cached);
      canvas.style.maxWidth = "100%";
      canvas.style.maxHeight = "100%";
      canvas.style.objectFit = "contain";
      canvas.draggable = false;
      wrapper.appendChild(canvas);
    } else {
      const placeholder = document.createElement("div");
      placeholder.textContent = `Page ${index + 1}`;
      placeholder.style.color = "#888";
      wrapper.appendChild(placeholder);
      void this.renderPage(index)
        .then((canvas) => {
          if (this.destroyed) return;
          wrapper.replaceChildren();
          const copy = cloneCanvas(canvas);
          copy.style.maxWidth = "100%";
          copy.style.maxHeight = "100%";
          copy.style.objectFit = "contain";
          copy.draggable = false;
          wrapper.appendChild(copy);
        })
        .catch(() => {
          // leave placeholder on failure
        });
    }

    return wrapper;
  }

  getProgress(pageIndex: number): BookProgress {
    return {
      pageIndex,
      updatedAt: new Date().toISOString(),
    };
  }

  async resize(width: number, height: number, restore?: BookProgress): Promise<number> {
    this.width = width;
    this.height = height;
    this.cache.clear();
    this.inflight.clear();
    const page = restore?.pageIndex ?? 0;
    await this.prepare(page);
    return page;
  }

  destroy(): void {
    this.destroyed = true;
    this.cache.clear();
    this.inflight.clear();
    void this.doc.cleanup();
  }

  private async renderPage(index: number): Promise<HTMLCanvasElement> {
    const cached = this.cache.get(index);
    if (cached) return cached;

    const existing = this.inflight.get(index);
    if (existing) return existing;

    const task = (async () => {
      const page = await this.doc.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      const fitScale = Math.min(this.width / base.width, this.height / base.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: fitScale * dpr });

      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.style.width = `${Math.ceil(viewport.width / dpr)}px`;
      canvas.style.height = `${Math.ceil(viewport.height / dpr)}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not get canvas context");

      await page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      }).promise;

      this.cache.set(index, canvas);
      this.inflight.delete(index);
      return canvas;
    })();

    this.inflight.set(index, task);
    return task;
  }
}

function cloneCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.drawImage(source, 0, 0);
  }
  return canvas;
}
