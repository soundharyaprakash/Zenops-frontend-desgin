"use client";

import React from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { useCMDB } from "@/context/cmdb-context";

interface FeatureGateProps {
  featureKey: string;
  featureName?: string;
  children: React.ReactNode;
}

export function FeatureGate({ featureKey, featureName, children }: FeatureGateProps) {
  const { entitlements, activeTenant } = useCMDB();

  if (entitlements.isEnabled(featureKey)) {
    return <>{children}</>;
  }

  return (
    <div className="max-w-xl mx-auto py-12 px-4">
      <EmptyState
        icon={<Lock className="w-6 h-6" />}
        title="Upgrade required"
        description={`${featureName || "This module"} is not included in the ${entitlements.planName} plan for ${activeTenant}. Contact your Platform Administrator to upgrade or enable this feature.`}
        action={
          <Link href="/dashboard">
            <Button variant="primary" size="sm">
              Back to Dashboard
            </Button>
          </Link>
        }
      />
    </div>
  );
}
