import { createFileRoute } from "@tanstack/react-router";
import { ShotDesk } from "@/components/journal/ShotDesk";

export const Route = createFileRoute("/shots")({
  component: ShotDesk,
});
