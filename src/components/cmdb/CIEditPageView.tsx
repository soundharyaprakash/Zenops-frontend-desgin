"use client";

import React from "react";
import { useParams, useRouter } from "next/navigation";
import { useCMDB } from "@/context/cmdb-context";
import { CIForm } from "@/components/cmdb/CIForm";
import { Button } from "@/components/ui";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { usePermission } from "@/components/rbac/usePermission";
import { AccessDenied } from "@/components/rbac/AccessDenied";
import { PERMISSIONS } from "@/lib/rbac/permissions";

export function CIEditPageView() {
  const params = useParams();
  const router = useRouter();
  const { getCIById } = useCMDB();

  const id = Array.isArray(params?.id) ? params.id[0] : (params?.id as string);
  const ci = getCIById(id);

  const { allowed: canEditThisCI, reason: editDenyReason } = usePermission(
    PERMISSIONS.CI_EDIT,
    ci
      ? {
          id: ci.id,
          name: ci.name,
          environment: ci.environment,
          ciClass: ci.ciClass,
          ownerGroup: ci.supportGroup || ci.owner,
          owner: ci.owner,
          service: (ci as any).businessService || (ci as any).service,
          services: (ci as any).services,
        }
      : undefined
  );

  if (!ci) {
    return (
      <div className="py-20 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-500 mx-auto flex items-center justify-center">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-default">
          Configuration Item Not Found
        </h2>
        <p className="text-sm text-slate-500">
          The requested CI ID &quot;{id}&quot; does not exist in the active CMDB catalog.
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => router.push("/cis")}
          leftIcon={<ArrowLeft className="w-4 h-4" />}
        >
          Return to CI Inventory
        </Button>
      </div>
    );
  }

  if (!canEditThisCI) {
    return (
      <AccessDenied
        requiredPermission={PERMISSIONS.CI_EDIT}
        reason={editDenyReason || "Editing this CI is restricted by your role or ownership scope."}
      />
    );
  }

  return (
    <div className="space-y-6">
      <CIForm initialCI={ci} isEdit={true} />
    </div>
  );
}

