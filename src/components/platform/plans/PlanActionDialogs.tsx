"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Plus, RotateCcw } from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { FEATURE_CATEGORIES, type CatalogFeature, type FeatureCategory } from "@/lib/platform/catalog";
import { PLAN_ORDER } from "@/lib/platform/plans";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { TenantPlan } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

interface AddFeatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  plans: Record<TenantPlan, PlatformPlanConfig>;
  onAdd: (input: {
    name: string;
    description: string;
    category: FeatureCategory;
    plans: TenantPlan[];
  }) => void;
}

export function AddFeatureModal({ isOpen, onClose, plans, onAdd }: AddFeatureModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<FeatureCategory>("Core CMDB");
  const [selectedPlans, setSelectedPlans] = useState<TenantPlan[]>(["mid", "enterprise"]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setDescription("");
      setCategory("Core CMDB");
      setSelectedPlans(["mid", "enterprise"]);
      setError(null);
    }
  }, [isOpen]);

  const togglePlan = (p: TenantPlan) => {
    setSelectedPlans((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError("Feature name is required.");
      return;
    }
    onAdd({
      name: name.trim(),
      description: description.trim() || "Platform capability",
      category,
      plans: selectedPlans,
    });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="md">
      <ModalHeader
        title="Add Catalog Feature"
        subtitle="Create a new capability and assign initial plan entitlements."
        onClose={onClose}
      />
      <form onSubmit={handleSubmit}>
        <ModalBody className="space-y-4">
          {error && (
            <div className="p-2.5 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger">
              {error}
            </div>
          )}

          <Input
            label="Feature name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Multi-Region Failover Sync"
          />

          <Select
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value as FeatureCategory)}
          >
            {FEATURE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-secondary uppercase tracking-wider">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of what this feature unlocks..."
              className="w-full rounded-input bg-surface border border-border-strong p-3 text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-secondary uppercase tracking-wider">
              Include in plans
            </span>
            <div className="grid grid-cols-3 gap-2">
              {PLAN_ORDER.map((planId) => {
                const active = selectedPlans.includes(planId);
                return (
                  <button
                    key={planId}
                    type="button"
                    onClick={() => togglePlan(planId)}
                    className={cn(
                      "px-2.5 py-2 rounded-button-sm border text-xs font-medium transition-colors",
                      active
                        ? "bg-primary/10 border-primary text-primary font-semibold"
                        : "bg-surface border-border text-secondary hover:text-default"
                    )}
                  >
                    {plans[planId].name}
                  </button>
                );
              })}
            </div>
          </div>
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" leftIcon={<Plus className="w-3.5 h-3.5" />}>
            Add Feature
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

interface ConfirmRemoveFeatureModalProps {
  pending: {
    feature: CatalogFeature;
    planId: TenantPlan;
    planName: string;
    impactedTenants: number;
  } | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function ConfirmRemoveFeatureModal({
  pending,
  onClose,
  onConfirm,
}: ConfirmRemoveFeatureModalProps) {
  return (
    <Modal isOpen={Boolean(pending)} onClose={onClose} size="sm">
      <ModalHeader
        title="Remove feature from plan?"
        subtitle={pending ? `${pending.feature.name} · ${pending.planName}` : undefined}
        onClose={onClose}
      />
      {pending && (
        <ModalBody className="space-y-2 text-xs text-secondary">
          <div className="p-3 rounded-button-sm bg-warning-bg/50 border border-warning/30 text-default flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            <span>
              <strong className="tabular-nums">{pending.impactedTenants}</strong> active or trial
              tenant(s) on <strong>{pending.planName}</strong> currently rely on this entitlement.
            </span>
          </div>
        </ModalBody>
      )}
      <ModalFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" variant="danger" onClick={onConfirm}>
          Remove Feature
        </Button>
      </ModalFooter>
    </Modal>
  );
}

interface ResetCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function ResetCatalogModal({ isOpen, onClose, onConfirm }: ResetCatalogModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="sm">
      <ModalHeader
        title="Reset plans & catalog to defaults?"
        subtitle="Restores seeded pricing, CI limits, and feature entitlements."
        onClose={onClose}
      />
      <ModalFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="danger"
          leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          onClick={onConfirm}
        >
          Reset to Defaults
        </Button>
      </ModalFooter>
    </Modal>
  );
}
