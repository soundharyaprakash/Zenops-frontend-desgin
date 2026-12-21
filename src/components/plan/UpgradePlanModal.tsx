"use client";

import React from "react";
import { Modal, ModalBody, ModalHeader } from "@/components/ui/Modal";
import type { UpgradeCheckoutOrder } from "@/lib/plan/checkout-helpers";
import type { PlanCatalogSnapshot } from "@/lib/plan/plan-selectors";
import type { TenantPlan } from "@/lib/platform/types";
import { ComparePlansGrid } from "./ComparePlansGrid";

interface UpgradePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  snapshot: PlanCatalogSnapshot;
  currentPlan: TenantPlan;
  tenantName: string;
  onStartUpgrade: (order: UpgradeCheckoutOrder) => void;
  onContactSales: (note?: string) => void;
}

export function UpgradePlanModal({
  isOpen,
  onClose,
  snapshot,
  currentPlan,
  tenantName,
  onStartUpgrade,
  onContactSales,
}: UpgradePlanModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="5xl">
      <ModalHeader
        title="Compare Plans & Upgrade"
        subtitle={`Choose the right ZenOps tier for ${tenantName}.`}
        onClose={onClose}
      />
      <ModalBody>
        <ComparePlansGrid
          snapshot={snapshot}
          currentPlan={currentPlan}
          onStartUpgrade={(order) => {
            onClose();
            onStartUpgrade(order);
          }}
          onContactSales={(note) => {
            onClose();
            onContactSales(note);
          }}
        />
      </ModalBody>
    </Modal>
  );
}
