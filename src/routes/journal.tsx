import { createFileRoute } from "@tanstack/react-router";
import { JournalDesk } from "@/components/journal/JournalDesk";

export const Route = createFileRoute("/journal")({
  component: JournalDesk,
});
