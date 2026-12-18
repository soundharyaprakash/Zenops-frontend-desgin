import { AuditHistoryView } from "@/components/cmdb/AuditHistoryView";
import { FeatureGate } from "@/components/cmdb/FeatureGate";

export default function CIAuditHistoryPage() {
  return (
    <FeatureGate featureKey="audit.history" featureName="Audit History">
      <AuditHistoryView />
    </FeatureGate>
  );
}
