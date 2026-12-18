import { Metadata } from "next";
import { StagingView } from "@/components/cmdb/StagingView";
import { FeatureGate } from "@/components/cmdb/FeatureGate";

export const metadata: Metadata = {
  title: "ZenOps",
  description: "Raw discovery payload ingestion buffer and staging pipeline.",
};

export default function StagingPage() {
  return (
    <FeatureGate featureKey="ire.staging" featureName="Raw Discovery Staging">
      <StagingView />
    </FeatureGate>
  );
}
