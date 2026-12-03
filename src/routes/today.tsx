import { createFileRoute } from "@tanstack/react-router";
import { TodayDashboard } from "@/components/today/TodayDashboard";

export const Route = createFileRoute("/today")({
  component: TodayDashboard,
});
