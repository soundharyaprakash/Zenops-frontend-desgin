"use client";

import React, { useEffect, useState } from "react";
import { Clock, ShieldAlert, Square } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Lozenge } from "@/components/ui/Lozenge";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { useCMDB } from "@/context/cmdb-context";
import { useSupport } from "@/lib/platform/support-store";
import { usePlatformTenants } from "@/lib/platform/tenants-store";
import { formatCountdownMs, getScopeBadgeProps } from "./support/supportDisplay";

export function ActiveSessionBanner() {
  const { showToast } = useCMDB();
  const { activeSession, endSession, hydrated } = useSupport();
  const { tenants } = usePlatformTenants();

  const [nowMs, setNowMs] = useState<number | null>(null);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  useEffect(() => {
    if (!activeSession) {
      setNowMs(null);
      return;
    }
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [activeSession]);

  if (!hydrated || !activeSession) return null;

  const tenant = tenants.find((t) => t.id === activeSession.tenantId);
  const tenantName = tenant?.name || activeSession.tenantId;
  const scopeBadge = getScopeBadgeProps(activeSession.scope);
  const remainingMs =
    nowMs !== null ? new Date(activeSession.expiresAt).getTime() - nowMs : 0;

  return (
    <>
      <div
        role="status"
        className="w-full bg-warning-bg/70 border-b border-warning/40 px-3.5 sm:px-5 lg:px-6 py-2.5"
      >
        <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 flex-wrap text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-default">
              <ShieldAlert className="w-4 h-4 text-warning shrink-0" />
              Active Support Session:
            </span>
            <span className="font-semibold text-default">{tenantName}</span>
            <span className="font-mono text-[11px] text-secondary">
              ({activeSession.id})
            </span>
            <Lozenge appearance="subtle" variant={scopeBadge.variant} size="sm">
              {scopeBadge.label}
            </Lozenge>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lozenge bg-surface border border-border font-mono font-semibold text-default tabular-nums">
              <Clock className="w-3 h-3 text-warning" />
              {nowMs !== null ? formatCountdownMs(remainingMs) : "--:--"}
            </span>
          </div>

          <Button
            type="button"
            variant="danger"
            size="sm"
            leftIcon={<Square className="w-3 h-3 fill-current" />}
            onClick={() => setConfirmEndOpen(true)}
          >
            End session
          </Button>
        </div>
      </div>

      <Modal isOpen={confirmEndOpen} onClose={() => setConfirmEndOpen(false)} size="sm">
        <ModalHeader
          title="End active support session?"
          subtitle={`${tenantName} · ${activeSession.id}`}
          onClose={() => setConfirmEndOpen(false)}
        />
        <ModalBody className="text-xs text-secondary">
          Ending this session immediately revokes temporary diagnostic access and records an audit event.
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmEndOpen(false)}>
            Keep active
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              endSession(activeSession.id, tenantName);
              setConfirmEndOpen(false);
              showToast("info", "Support session ended", `Closed session for ${tenantName}.`);
            }}
          >
            End Session
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
