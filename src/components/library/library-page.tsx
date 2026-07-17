import { Link } from "@tanstack/react-router";
import { BookPlusIcon, MoreVerticalIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { coverUrl, deleteBook, importBook } from "@/lib/library";
import { listBooks } from "@/lib/store";
import type { BookMeta } from "@/lib/types";
import { cn } from "@/lib/utils";

export function LibraryPage() {
  const [books, setBooks] = useState<BookMeta[] | null>(null);
  const [importing, setImporting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await listBooks();
      setBooks(list);
    } catch (err) {
      console.error(err);
      setBooks([]);
      toast.error("Could not load library");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onImport = async () => {
    setImporting(true);
    try {
      const book = await importBook();
      if (book) {
        toast.success(`Added “${book.title}”`);
        await refresh();
      }
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const onDelete = async (book: BookMeta) => {
    try {
      await deleteBook(book);
      toast.success(`Removed “${book.title}”`);
      await refresh();
    } catch (err) {
      console.error(err);
      toast.error("Could not remove book");
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6">
      <header className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Library</h1>
          <p className="text-sm text-muted-foreground">EPUB and PDF books on this device</p>
        </div>
        <Button onClick={onImport} disabled={importing} className="min-h-11">
          <BookPlusIcon data-icon="inline-start" />
          {importing ? "Importing…" : "Add book"}
        </Button>
      </header>

      {books === null ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="aspect-[2/3] w-full rounded-lg" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : books.length === 0 ? (
        <Empty className="border border-dashed py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookPlusIcon />
            </EmptyMedia>
            <EmptyTitle>No books yet</EmptyTitle>
            <EmptyDescription>
              Import an EPUB or PDF to start reading with page-flip animation.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={onImport} disabled={importing} className="min-h-11">
              <BookPlusIcon data-icon="inline-start" />
              Add your first book
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {books.map((book) => (
            <BookCard key={book.id} book={book} onDelete={onDelete} />
          ))}
        </div>
      )}
    </div>
  );
}

function BookCard({ book, onDelete }: { book: BookMeta; onDelete: (book: BookMeta) => void }) {
  const [cover, setCover] = useState<string | undefined>();
  const coverObjectUrl = useRef<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void coverUrl(book).then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (coverObjectUrl.current) {
        URL.revokeObjectURL(coverObjectUrl.current);
      }
      coverObjectUrl.current = url;
      setCover(url);
    });
    return () => {
      cancelled = true;
      if (coverObjectUrl.current) {
        URL.revokeObjectURL(coverObjectUrl.current);
        coverObjectUrl.current = undefined;
      }
    };
  }, [book]);

  const progress =
    book.progress && book.pageCount
      ? Math.min(100, Math.round(((book.progress.pageIndex + 1) / book.pageCount) * 100))
      : null;

  return (
    <article className="group relative flex flex-col gap-2">
      <Link
        to="/reader/$bookId"
        params={{ bookId: book.id }}
        className="block overflow-hidden rounded-lg outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div
          className={cn(
            "book-cover-hover aspect-[2/3] w-full overflow-hidden rounded-lg bg-muted shadow-sm",
            "transition-transform duration-150 ease-out",
          )}
        >
          {cover ? (
            <img src={cover} alt="" className="size-full object-cover" draggable={false} />
          ) : (
            <div className="flex size-full items-center justify-center bg-gradient-to-br from-muted to-muted-foreground/20 p-4 text-center">
              <span className="line-clamp-4 text-sm font-medium text-muted-foreground">
                {book.title}
              </span>
            </div>
          )}
        </div>
      </Link>

      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0 flex-1">
          <Link
            to="/reader/$bookId"
            params={{ bookId: book.id }}
            className="block truncate text-sm font-medium hover:underline"
          >
            {book.title}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{book.author}</p>
          {progress !== null && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              <span className="tabular-nums">{progress}%</span>
            </p>
          )}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Options for ${book.title}`}
                className="shrink-0"
              />
            }
          >
            <MoreVerticalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem variant="destructive" onClick={() => onDelete(book)}>
                <Trash2Icon />
                Remove
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </article>
  );
}
