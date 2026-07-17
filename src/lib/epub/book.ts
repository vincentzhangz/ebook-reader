import type { TocItem } from "../types";
import { EpubArchive } from "./archive";
import { loadChapterHtml } from "./chapter";
import { parseNavigation } from "./navigation";
import { type EpubMetadata, parsePackage, type SpineItem } from "./package";
import { ResourceStore } from "./resources";

export class EpubBook {
  readonly archive: EpubArchive;
  readonly metadata: EpubMetadata;
  readonly spine: SpineItem[];
  readonly toc: TocItem[];
  private resources: ResourceStore;
  private destroyed = false;

  private constructor(
    archive: EpubArchive,
    metadata: EpubMetadata,
    spine: SpineItem[],
    toc: TocItem[],
    resources: ResourceStore,
  ) {
    this.archive = archive;
    this.metadata = metadata;
    this.spine = spine;
    this.toc = toc;
    this.resources = resources;
  }

  static open(bytes: Uint8Array): EpubBook {
    const archive = EpubArchive.fromBytes(bytes);
    const pkg = parsePackage(archive);
    const toc = parseNavigation(archive, pkg);
    const resources = new ResourceStore(archive, pkg);
    // Prefer linear spine items for reading order
    const spine = pkg.spine.filter((s) => s.linear);
    const readingSpine = spine.length > 0 ? spine : pkg.spine;
    return new EpubBook(archive, pkg.metadata, readingSpine, toc, resources);
  }

  loadChapterHtml(index: number): string {
    if (this.destroyed) return "<p></p>";
    const item = this.spine[index];
    if (!item) return "<p></p>";
    return loadChapterHtml(this.archive, this.resources, item.href);
  }

  coverBytes(): Uint8Array | undefined {
    const href = this.metadata.coverHref;
    if (!href) return undefined;
    return this.archive.file(href);
  }

  destroy(): void {
    this.destroyed = true;
    this.resources.destroy();
  }
}

export type { EpubMetadata, SpineItem };
