"use client";

import React, { useState } from "react";
import { Clock, History, Inbox, MessageSquarePlus, Plus, RotateCcw, Shield, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Tabs } from "@/components/ui/Tabs";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useCMDB } from "@/context/cmdb-context";
import { useSupport } from "@/lib/platform/support-store";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { SupportKpiStrip } from "@/components/platform/support/SupportKpiStrip";
import { RequestsInbox } from "@/components/platform/support/RequestsInbox";
import { RequestDetailPanel } from "@/components/platform/support/RequestDetailPanel";
import { AccessWizard } from "@/components/platform/support/AccessWizard";
import { SessionCard } from "@/components/platform/support/SessionCard";
import { RoleRequestsList } from "@/components/platform/support/RoleRequestsList";
import { SupportHistory } from "@/components/platform/support/SupportHistory";
import { CustomerRequestsTab } from "@/components/platform/support/customer-requests/CustomerRequestsTab";
import { useAllCustomerRequests } from "@/lib/plan/requests-store";

export default function PlatformSupportPage() {
  const { showToast } = useCMDB();
  const {
    requests,
    sessions,
    hydrated: supportHydrated,
    approveRequest,
    denyRequest,
    startSession,
    endSession,
    resetMockData,
  } = useSupport();
  const { tenants, hydrated: tenantsHydrated } = usePlatformTenants();
  const { requests: customerRequests } = useAllCustomerRequests();

  const [activeTab, setActiveTab] = useState("requests");
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const hydrated = supportHydrated && tenantsHydrated;
  const selectedRequest = requests.find((r) => r.id === selectedRequestId) || null;
  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const roleCount = requests.filter((r) => r.type === "role_escalation").length;
  const openCustomerReqCount = customerRequests.filter((r) =>
    ["submitted", "in_review", "quoted", "approved"].includes(r.status)
  ).length;

  if (!hydrated) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
        <Skeleton className="h-12 w-96 rounded-button" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-default">
            Support tools
          </h1>
          <p className="text-xs text-secondary mt-1">
            Review access/role escalation requests and manage time-boxed, audited diagnostic sessions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
            onClick={() => {
              resetMockData();
              showToast("info", "Support data reset", "Restored seeded requests and sessions.");
            }}
          >
            Reset demo data
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-3.5 h-3.5" />}
            onClick={() => setWizardOpen(true)}
          >
            Start Support Session
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <SupportKpiStrip requests={requests} sessions={sessions} />

      {/* Tabs */}
      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          {
            id: "requests",
            label: "Requests",
            count: pendingCount,
            icon: <Inbox className="w-3.5 h-3.5" />,
          },
          {
            id: "sessions",
            label: "Sessions",
            count: sessions.length,
            icon: <Clock className="w-3.5 h-3.5" />,
          },
          {
            id: "roles",
            label: "Role requests",
            count: roleCount,
            icon: <UserCheck className="w-3.5 h-3.5" />,
          },
          {
            id: "history",
            label: "History",
            icon: <History className="w-3.5 h-3.5" />,
          },
          {
            id: "customer_requests",
            label: "Customer requests",
            count: openCustomerReqCount,
            icon: <MessageSquarePlus className="w-3.5 h-3.5" />,
          },
        ]}
      />

      {activeTab === "requests" && (
        <RequestsInbox
          requests={requests}
          tenants={tenants}
          onSelectRequest={(req) => setSelectedRequestId(req.id)}
        />
      )}

      {activeTab === "sessions" && (
        sessions.length === 0 ? (
          <EmptyState
            icon={<Shield className="w-5 h-5" />}
            title="No support sessions recorded"
            description="Start a time-boxed session to inspect or remediate a tenant workspace."
            action={
              <Button type="button" variant="primary" size="sm" onClick={() => setWizardOpen(true)}>
                Start Support Session
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sessions.map((ses) => (
              <SessionCard
                key={ses.id}
                session={ses}
                tenants={tenants}
                onEndSession={(id, tName) => {
                  endSession(id, tName);
                  showToast("info", "Support session ended", `Closed session for ${tName}.`);
                }}
              />
            ))}
          </div>
        )
      )}

      {activeTab === "roles" && (
        <RoleRequestsList
          requests={requests}
          tenants={tenants}
          onSelectRequest={(req) => setSelectedRequestId(req.id)}
        />
      )}

      {activeTab === "history" && (
        <SupportHistory
          requests={requests}
          sessions={sessions}
          tenants={tenants}
          onExportSuccess={(count) =>
            showToast("success", "History exported", `${count} support records exported to CSV.`)
          }
        />
      )}

      {activeTab === "customer_requests" && (
        <CustomerRequestsTab tenants={tenants} />
      )}

      {/* Request Detail Drawer */}
      <RequestDetailPanel
        request={selectedRequest}
        tenants={tenants}
        onClose={() => setSelectedRequestId(null)}
        onApprove={(id, opts) => {
          approveRequest(id, opts);
          showToast("success", "Request approved", `Approved ${opts.scope} access for ${opts.tenantName}.`);
        }}
        onDeny={(id, reason, tenantName) => {
          denyRequest(id, reason, tenantName);
          showToast("warning", "Request denied", `Denied request for ${tenantName}.`);
        }}
      />

      {/* Access Wizard Modal */}
      <AccessWizard
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        tenants={tenants}
        onStartSession={(input) => {
          const created = startSession(input);
          showToast(
            "warning",
            "Support session started",
            `${input.tenantName} (${created.id}) · ${input.scope} · ${input.duration}`
          );
        }}
      />
    </div>
  );
}
