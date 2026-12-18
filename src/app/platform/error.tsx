"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw, ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

export default function PlatformError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("ZenOps Platform Control Plane Error:", error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <Card className="max-w-md w-full bg-surface border border-border rounded-card p-8 text-center space-y-5 shadow-card">
        <div className="w-12 h-12 rounded-card bg-danger/10 border border-danger/20 text-danger flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold tracking-tight text-default">
            Control Plane View Error
          </h1>
          <p className="text-xs text-secondary leading-relaxed">
            An unexpected error occurred while rendering this Platform Admin view. Your
            other workspace modules remain unaffected.
          </p>
          {error?.message && (
            <p className="text-[11px] font-mono text-muted bg-sunken border border-border rounded-input px-3 py-2 break-words">
              {error.message}
            </p>
          )}
        </div>
        <div className="pt-1 flex items-center gap-2 justify-center">
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => reset()}
          >
            Retry
          </Button>
          <Link href="/platform/tenants">
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
            >
              Tenants
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
