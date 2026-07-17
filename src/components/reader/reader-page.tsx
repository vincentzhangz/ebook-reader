import { Link, useParams } from "@tanstack/react-router";
import { ArrowLeftIcon, Loader2Icon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import {
  type FlipBookHandle,
  FlipBookViewer,
  flipBookPageDimensions,
} from "@/components/flip-book/flip-book-viewer";
import { CustomiseThemeSheet } from "@/components/reader/customise-theme-sheet";
import { ReaderFabMenu } from "@/components/reader/reader-fab-menu";
import { ReaderSettingsSheet } from "@/components/reader/reader-settings-sheet";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { readBookBytes } from "@/lib/library";
import { EpubPageSource } from "@/lib/page-sources/epub-source";
import { PdfPageSource } from "@/lib/page-sources/pdf-source";
import {
  getBook,
  getReaderSettings,
  saveReaderSettings,
  touchOpened,
  updateProgress,
} from "@/lib/store";
import type { BookMeta, PageSource, ReaderSettings, TocItem } from "@/lib/types";
import { DEFAULT_READER_SETTINGS, themeTokens } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ReaderPage() {
  const { bookId } = useParams({ from: "/reader/$bookId" });
  const reduceMotion = useReducedMotion();
  const flipRef = useRef<FlipBookHandle>(null);

  const [book, setBook] = useState<BookMeta | null>(null);
  const [source, setSource] = useState<PageSource | null>(null);
  const [epubSource, setEpubSource] = useState<EpubPageSource | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [chromeVisible, setChromeVisible] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [themesOpen, setThemesOpen] = useState(false);
  const [customiseOpen, setCustomiseOpen] = useState(false);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS);
  const [contentRevision, setContentRevision] = useState(0);
  const hideTimer = useRef<number | null>(null);
  const saveTimer = useRef<number | null>(null);
  const settingsSaveTimer = useRef<number | null>(null);
  const pageIndexRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let activeSource: PageSource | null = null;

    void (async () => {
      try {
        const meta = await getBook(bookId);
        if (!meta) {
          setError("Book not found");
          return;
        }
        if (cancelled) return;
        setBook(meta);
        await touchOpened(meta.id);

        const bytes = await readBookBytes(meta);
        const { width: initialW, height: initialH } = flipBookPageDimensions(false);
        const readerSettings = await getReaderSettings();
        if (cancelled) return;
        setSettings(readerSettings);

        const created =
          meta.format === "pdf"
            ? await PdfPageSource.create(bytes, initialW, initialH)
            : await EpubPageSource.create(bytes, initialW, initialH, readerSettings);

        if (cancelled) {
          created.destroy();
          return;
        }

        activeSource = created;
        const start = meta.progress?.pageIndex ?? 0;
        await created.prepare(start);
        pageIndexRef.current = start;
        setPageIndex(start);
        setSource(created);
        setEpubSource(created instanceof EpubPageSource ? created : null);
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to open book");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (saveTimer.current) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      if (activeSource) {
        void updateProgress(bookId, activeSource.getProgress(pageIndexRef.current));
      }
      activeSource?.destroy();
    };
  }, [bookId]);

  const tapStart = useRef<{ x: number; y: number } | null>(null);

  const toggleChrome = useCallback(() => {
    setChromeVisible((v) => {
      const next = !v;
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      if (next) {
        hideTimer.current = window.setTimeout(() => setChromeVisible(false), 3200);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, []);

  const onPageChange = useCallback(
    (index: number) => {
      pageIndexRef.current = index;
      setPageIndex(index);
      // Keep chrome hidden while swiping/flipping — only taps toggle UI.
      if (!book || !source) return;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void updateProgress(book.id, source.getProgress(index));
      }, 400);
    },
    [book, source],
  );

  const onReaderPointerDown = useCallback((e: ReactPointerEvent) => {
    tapStart.current = { x: e.clientX, y: e.clientY };
  }, []);

  const onReaderPointerUp = useCallback(
    (e: ReactPointerEvent) => {
      const start = tapStart.current;
      tapStart.current = null;
      if (!start) return;
      const dx = Math.abs(e.clientX - start.x);
      const dy = Math.abs(e.clientY - start.y);
      // Ignore swipes / page-drag gestures.
      if (dx > 12 || dy > 12) return;
      toggleChrome();
    },
    [toggleChrome],
  );

  const onSettingsChange = useCallback(
    (next: ReaderSettings) => {
      setSettings(next);
      if (settingsSaveTimer.current) {
        window.clearTimeout(settingsSaveTimer.current);
      }
      settingsSaveTimer.current = window.setTimeout(() => {
        void saveReaderSettings(next);
      }, 250);

      if (!epubSource) {
        setContentRevision((t) => t + 1);
        return;
      }

      // Capture position before re-pagination — never jump back to page 0.
      const restore = epubSource.getProgress(pageIndexRef.current);
      void epubSource.applySettings(next, restore).then((newIndex) => {
        pageIndexRef.current = newIndex;
        setPageIndex(newIndex);
        flipRef.current?.turnToPage(newIndex);
        setContentRevision((t) => t + 1);
      });
    },
    [epubSource],
  );

  const pageCount = source?.pageCount ?? 1;
  const progressPercent =
    pageCount <= 1 ? 0 : Math.round((pageIndex / Math.max(1, pageCount - 1)) * 100);
  const theme = themeTokens(settings.themeId);

  if (error) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6">
        <p className="text-destructive">{error}</p>
        <Button render={<Link to="/" />}>Back to library</Button>
      </div>
    );
  }

  if (!book || !source) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3">
        <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Opening book…</p>
      </div>
    );
  }

  const chromeTransition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: [0.215, 0.61, 0.355, 1] as const };

  return (
    <div
      className="relative h-dvh overflow-hidden"
      style={{ background: theme.background }}
      onPointerDown={onReaderPointerDown}
      onPointerUp={onReaderPointerUp}
      onPointerCancel={() => {
        tapStart.current = null;
      }}
    >
      <FlipBookViewer
        ref={flipRef}
        source={source}
        initialPage={pageIndex}
        onPageChange={onPageChange}
        className="h-full"
        pageBackground={theme.background}
        stageBackground={theme.background}
        contentRevision={contentRevision}
      />

      {(themesOpen || customiseOpen || tocOpen) && (
        <div className="pointer-events-none absolute inset-0 z-30 bg-black/20" />
      )}

      <motion.div
        className="pointer-events-none absolute top-0 left-0 z-40 pt-[env(safe-area-inset-top)]"
        initial={false}
        animate={{
          opacity: chromeVisible ? 1 : 0,
          y: chromeVisible ? 0 : -8,
        }}
        transition={chromeTransition}
        style={{ pointerEvents: chromeVisible ? "auto" : "none" }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Button
          variant="secondary"
          size="icon"
          className="m-3 min-h-11 min-w-11 border bg-background/90 shadow-sm backdrop-blur-sm"
          aria-label="Back to library"
          render={<Link to="/" />}
        >
          <ArrowLeftIcon />
        </Button>
      </motion.div>

      <motion.p
        className="pointer-events-none absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 rounded-md border bg-background/90 px-2.5 py-1 text-xs tabular-nums text-muted-foreground shadow-sm backdrop-blur-sm"
        initial={false}
        animate={{ opacity: chromeVisible ? 1 : 0 }}
        transition={chromeTransition}
      >
        {pageIndex + 1} of {pageCount}
      </motion.p>

      <ReaderFabMenu
        visible={chromeVisible && !themesOpen && !customiseOpen && !tocOpen}
        progressPercent={progressPercent}
        showContents={book.format === "epub" && (source.toc?.length ?? 0) > 0}
        onContents={() => {
          setTocOpen(true);
          setChromeVisible(false);
        }}
        onThemes={() => {
          setThemesOpen(true);
          setChromeVisible(false);
        }}
        onComingSoon={(label) => toast.message(`${label} — coming soon`)}
      />

      <TocSheet
        open={tocOpen}
        onOpenChange={setTocOpen}
        items={source.toc ?? []}
        onSelect={(item) => {
          const idx = source.pageIndexForToc?.(item.href);
          if (idx !== undefined) {
            flipRef.current?.turnToPage(idx);
            setTocOpen(false);
          } else {
            toast.message("Chapter not loaded yet — try again in a moment");
            void source.prepare(pageIndex + 20).then(() => {
              const retry = source.pageIndexForToc?.(item.href);
              if (retry !== undefined) {
                flipRef.current?.turnToPage(retry);
                setTocOpen(false);
              }
            });
          }
        }}
      />

      <ReaderSettingsSheet
        open={themesOpen}
        onOpenChange={setThemesOpen}
        settings={settings}
        onChange={onSettingsChange}
        onCustomise={() => {
          setThemesOpen(false);
          setCustomiseOpen(true);
        }}
      />

      <CustomiseThemeSheet
        open={customiseOpen}
        onOpenChange={setCustomiseOpen}
        settings={settings}
        onChange={onSettingsChange}
      />
    </div>
  );
}

function TocSheet({
  open,
  onOpenChange,
  items,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: TocItem[];
  onSelect: (item: TocItem) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="flex max-h-[80dvh] w-full flex-col gap-0 rounded-t-xl pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-auto sm:max-w-lg"
      >
        <SheetHeader className="px-1 pb-2">
          <SheetTitle>Contents</SheetTitle>
        </SheetHeader>
        <ScrollArea className="flex-1 px-1">
          <nav className="flex flex-col gap-1 pb-4">
            {items.map((item) => (
              <TocNode key={item.id} item={item} depth={0} onSelect={onSelect} />
            ))}
          </nav>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}

function TocNode({
  item,
  depth,
  onSelect,
}: {
  item: TocItem;
  depth: number;
  onSelect: (item: TocItem) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        className={cn(
          "min-h-11 rounded-md px-3 py-2 text-left text-sm transition-colors duration-150 ease-out",
          "hover:bg-muted focus-visible:bg-muted focus-visible:outline-none",
        )}
        style={{ paddingLeft: `${0.75 + depth * 0.75}rem` }}
        onClick={() => onSelect(item)}
      >
        {item.label}
      </button>
      {item.children?.map((child) => (
        <TocNode key={child.id} item={child} depth={depth + 1} onSelect={onSelect} />
      ))}
    </div>
  );
}
