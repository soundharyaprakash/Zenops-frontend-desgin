import { TenantDetailView } from "@/components/platform/tenants/TenantDetailView";

export default function PlatformTenantDetailPage({
  params,
}: {
  params: { id: string };
}) {
  return <TenantDetailView tenantId={params.id} />;
}
