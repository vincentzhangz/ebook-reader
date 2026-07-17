import { createFileRoute } from "@tanstack/react-router";
import { ReaderPage } from "@/components/reader/reader-page";

export const Route = createFileRoute("/reader/$bookId")({
  component: ReaderPage,
});
