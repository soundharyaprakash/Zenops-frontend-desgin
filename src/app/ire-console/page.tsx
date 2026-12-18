import { Metadata } from "next";
import { IREConsoleView } from "@/components/cmdb/IREConsoleView";
import { FeatureGate } from "@/components/cmdb/FeatureGate";

export const metadata: Metadata = {
  title: "ZenOps",
  description: "Identification & Reconciliation Engine simulator and attribute precedence tester.",
};

export default function IREConsolePage() {
  return (
    <FeatureGate featureKey="ire.console" featureName="IRE Test Console">
      <IREConsoleView />
    </FeatureGate>
  );
}
