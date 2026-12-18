"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, Clock, Send } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useDisplayCurrency } from "@/lib/currency/currency-context";
import type { TenantBillingRecord } from "@/lib/platform/billing";

interface CollectionsPanelProps {
  records: TenantBillingRecord[];
  onSendReminder: (record: TenantBillingRecord) => void;
}

export function CollectionsPanel({ records, onSendReminder }: CollectionsPanelProps) {
  const { formatDisplayMoney } = useDisplayCurrency();

  const pastDue = records.filter(
    (r) => r.isBillable && r.paymentStatus === "past_due"
  );
  const upcomingDue = records.filter(
    (r) => r.isBillable && r.paymentStatus === "due"
  );

  const renderGroup = (
    title: string,
    items: TenantBillingRecord[],
    isOverdue: boolean
  ) => (
    <Card className="p-5 bg-surface border border-border rounded-card shadow-card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isOverdue ? (
            <AlertCircle className="w-4 h-4 text-danger" />
          ) : (
            <Clock className="w-4 h-4 text-warning" />
          )}
          <h3 className="text-sm font-bold text-default">{title}</h3>
        </div>
        <Lozenge appearance="subtle" variant={isOverdue ? "danger" : "warning"} size="sm">
          {items.length}
        </Lozenge>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title={isOverdue ? "No past-due accounts" : "No upcoming due invoices"}
          description="All active subscriptions are in good standing."
        />
      ) : (
        <div className="divide-y divide-border/60">
          {items.map((rec) => (
            <div
              key={rec.tenant.id}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0">
                <Link
                  href={`/platform/tenants/${rec.tenant.id}`}
                  className="font-semibold text-default hover:text-primary transition-colors"
                >
                  {rec.tenant.name}
                </Link>
                <p className="text-[11px] text-secondary mt-0.5 tabular-nums">
                  {rec.planName} ·{" "}
                  <span className={isOverdue ? "text-danger font-medium" : "text-warning font-medium"}>
                    {isOverdue
                      ? `${rec.daysDelta} days overdue`
                      : `Due in ${rec.daysDelta} days`}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono font-bold text-default tabular-nums">
                  {formatDisplayMoney(rec.monthlyTotalUsd).formatted}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Send className="w-3 h-3" />}
                  onClick={() => onSendReminder(rec)}
                >
                  Send reminder
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {renderGroup("Past-Due Collections", pastDue, true)}
      {renderGroup("Upcoming Due", upcomingDue, false)}
    </div>
  );
}
