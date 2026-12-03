import { Metadata } from "next";
import { GeneralSettingsView } from "@/components/cmdb/settings/GeneralSettingsView";

export const metadata: Metadata = {
  title: "General Settings | ZenOps",
  description: "Tenant-scoped default currency and workspace governance preferences.",
};

export default function GeneralSettingsPage() {
  return <GeneralSettingsView />;
}
