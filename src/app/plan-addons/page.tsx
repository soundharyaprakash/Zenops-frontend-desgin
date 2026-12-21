import type { Metadata } from "next";
import { PlanAddonsView } from "@/components/plan/PlanAddonsView";

export const metadata: Metadata = {
  title: "ZenOps — Plan & Add-ons",
  description: "View subscription entitlements, workspace capacity, add-ons, and plan upgrades.",
};

export default function PlanAddonsPage() {
  return <PlanAddonsView />;
}
