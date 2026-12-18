import { AttestationCampaignsView } from "@/components/cmdb/AttestationCampaignsView";
import { FeatureGate } from "@/components/cmdb/FeatureGate";

export default function AttestationCampaignsPage() {
  return (
    <FeatureGate featureKey="attestation" featureName="Attestation Campaigns">
      <AttestationCampaignsView />
    </FeatureGate>
  );
}
