import { toCanvas } from "html-to-image";
import type { PageSource } from "@/lib/types";

const MAX_SIDE = 2048;
const MAX_CACHE = 8;

export type PageSnapshot = {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
};

type CacheKey = string;

function keyFor(pageIndex: number, width: number, height: number, revision: number): CacheKey {
  return `${pageIndex}@${width}x${height}#${revision}`;
}

function pixelRatioFor(width: number, height: number): number {
  const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
  const longest = Math.max(width, height) * dpr;
  if (longest <= MAX_SIDE) return dpr;
  return (MAX_SIDE / Math.max(width, height)) * 0.99;
}

function solidCanvas(width: number, height: number, fill: string): HTMLCanvasElement {
  const ratio = pixelRatioFor(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(width * ratio));
  canvas.height = Math.max(1, Math.floor(height * ratio));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.scale(ratio, ratio);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, width, height);
  }
  return canvas;
}

async function waitForImages(root: HTMLElement, timeoutMs = 1200): Promise<void> {
  const imgs = Array.from(root.querySelectorAll("img"));
  if (imgs.length === 0) return;

  await Promise.race([
    Promise.all(
      imgs.map(async (img) => {
        if (img.complete && img.naturalWidth > 0) return;
        try {
          if (typeof img.decode === "function") {
            await img.decode();
          } else {
            await new Promise<void>((resolve) => {
              img.addEventListener("load", () => resolve(), { once: true });
              img.addEventListener("error", () => resolve(), { once: true });
            });
          }
        } catch {
          // decode can reject for broken images — continue
        }
      }),
    ),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, timeoutMs);
    }),
  ]);
}

/** Capture a DOM page element to a canvas suitable for WebGL textures. */
export async function capturePage(
  el: HTMLElement,
  width: number,
  height: number,
  fallbackFill = "#faf9f6",
): Promise<HTMLCanvasElement> {
  try {
    await waitForImages(el);
    const pixelRatio = pixelRatioFor(width, height);
    const canvas = await toCanvas(el, {
      width,
      height,
      pixelRatio,
      cacheBust: true,
      skipFonts: false,
      preferredFontFormat: "woff2",
      style: {
        width: `${width}px`,
        height: `${height}px`,
        transform: "none",
        margin: "0",
        background: fallbackFill,
      },
    });
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      return canvas;
    }
  } catch {
    // fall through to solid fill — curl must still animate
  }
  return solidCanvas(width, height, fallbackFill);
}

export class PageSnapshotCache {
  private cache = new Map<CacheKey, PageSnapshot>();
  private inflight = new Map<CacheKey, Promise<PageSnapshot>>();
  private revision = 0;
  private lastSizeKey = "";
  private lastContentRevision = -1;
  private fallbackFill = "#faf9f6";

  setFallbackFill(color: string): void {
    this.fallbackFill = color;
  }

  /** Invalidate only when size or content revision actually changes. */
  invalidateFor(width: number, height: number, contentRevision: number): void {
    const sizeKey = `${width}x${height}`;
    if (sizeKey === this.lastSizeKey && contentRevision === this.lastContentRevision) {
      return;
    }
    this.lastSizeKey = sizeKey;
    this.lastContentRevision = contentRevision;
    this.invalidate();
  }

  invalidate(): void {
    this.revision += 1;
    this.cache.clear();
    this.inflight.clear();
  }

  get(pageIndex: number, width: number, height: number): PageSnapshot | null {
    return this.cache.get(keyFor(pageIndex, width, height, this.revision)) ?? null;
  }

  private touch(key: CacheKey, snap: PageSnapshot): void {
    // LRU: re-insert at end
    this.cache.delete(key);
    this.cache.set(key, snap);
    while (this.cache.size > MAX_CACHE) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  async ensure(
    source: PageSource,
    pageIndex: number,
    width: number,
    height: number,
  ): Promise<PageSnapshot> {
    if (pageIndex < 0 || pageIndex >= source.pageCount) {
      return {
        canvas: solidCanvas(width, height, this.fallbackFill),
        width,
        height,
      };
    }

    const key = keyFor(pageIndex, width, height, this.revision);
    const hit = this.cache.get(key);
    if (hit) {
      this.touch(key, hit);
      return hit;
    }

    const pending = this.inflight.get(key);
    if (pending) return pending;

    const work = (async (): Promise<PageSnapshot> => {
      try {
        await source.prepare(pageIndex);
        const el = source.getPageElement(pageIndex);
        const host = document.createElement("div");
        host.style.cssText = `
          position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;
          overflow:hidden;pointer-events:none;opacity:1;
          background:${this.fallbackFill};
        `;
        host.appendChild(el);
        document.body.appendChild(host);

        // One frame so layout/images settle before rasterizing.
        await new Promise<void>((r) => requestAnimationFrame(() => r()));

        const canvas = await capturePage(el, width, height, this.fallbackFill);
        host.remove();

        // If revision changed mid-capture, still return a usable snapshot
        // but do not store under a stale key.
        const snap: PageSnapshot = { canvas, width, height };
        if (key === keyFor(pageIndex, width, height, this.revision)) {
          this.touch(key, snap);
        }
        return snap;
      } catch {
        return {
          canvas: solidCanvas(width, height, this.fallbackFill),
          width,
          height,
        };
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, work);
    return work;
  }

  /** Precapture nearby pages during idle time. */
  precache(source: PageSource, center: number, width: number, height: number, step: number): void {
    const max = Math.max(0, source.pageCount - 1);
    const indices = [
      center,
      center - 1,
      center + 1,
      center - step,
      center + step,
      center + step + 1,
    ];
    const unique = [...new Set(indices)].filter((i) => i >= 0 && i <= max);

    const run = () => {
      void (async () => {
        for (const i of unique) {
          if (this.get(i, width, height)) continue;
          await this.ensure(source, i, width, height);
        }
      })();
    };

    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(run, { timeout: 800 });
    } else {
      window.setTimeout(run, 50);
    }
  }
}
