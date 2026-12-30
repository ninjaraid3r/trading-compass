import { createFileRoute } from "@tanstack/react-router";
import { ReflectDesk } from "@/components/journal/ReflectDesk";

export const Route = createFileRoute("/reflect")({
  component: ReflectDesk,
});
