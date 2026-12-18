import { DiscoverySourcesView } from "@/components/cmdb/DiscoverySourcesView";
import { FeatureGate } from "@/components/cmdb/FeatureGate";

export default function DiscoverySourcesPage() {
  return (
    <FeatureGate featureKey="discovery.connectors" featureName="Discovery Sources">
      <DiscoverySourcesView />
    </FeatureGate>
  );
}
