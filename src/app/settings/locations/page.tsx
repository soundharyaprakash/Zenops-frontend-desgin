import { Metadata } from "next";
import { LocationsManagementView } from "@/components/cmdb/settings/LocationsManagementView";

export const metadata: Metadata = {
  title: "Master Locations | ZenOps CMDB",
  description: "Tenant-scoped hierarchical Region-to-Rack master location catalog and CI reference governance.",
};

export default function LocationsSettingsPage() {
  return <LocationsManagementView />;
}
