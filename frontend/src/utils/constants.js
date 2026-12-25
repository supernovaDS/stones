import { Activity, CalendarDays, ListChecks } from "lucide-react";

export const navItems = [
  { id: "tasks", label: "Tasks", icon: ListChecks },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "insights", label: "Insights", icon: Activity }
];

export const priorityClasses = {
  high: "priority-high",
  medium: "priority-medium",
  low: "priority-low"
};
