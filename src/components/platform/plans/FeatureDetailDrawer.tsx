"use client";

import React, { useEffect, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Lozenge } from "@/components/ui/Lozenge";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { FEATURE_CATEGORIES, type CatalogFeature, type FeatureCategory } from "@/lib/platform/catalog";
import { PLAN_ORDER } from "@/lib/platform/plans";
import type { PlatformPlanConfig } from "@/lib/platform/plans-store";
import type { Tenant, TenantPlan } from "@/lib/platform/types";

interface FeatureDetailDrawerProps {
  feature: CatalogFeature | null;
  plans: Record<TenantPlan, PlatformPlanConfig>;
  planFeatures: Record<TenantPlan, string[]>;
  tenants: Tenant[];
  onClose: () => void;
  onUpdateFeature: (
    featureId: string,
    patch: { name: string; description: string; category: FeatureCategory }
  ) => void;
  onDeleteFeature: (featureId: string) => void;
}

export function FeatureDetailDrawer({
  feature,
  plans,
  planFeatures,
  tenants,
  onClose,
  onUpdateFeature,
  onDeleteFeature,
}: FeatureDetailDrawerProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<FeatureCategory>("Core CMDB");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (feature) {
      setName(feature.name);
      setDescription(feature.description);
      setCategory(feature.category);
      setConfirmDelete(false);
    }
  }, [feature]);

  if (!feature) return null;

  const includedPlans = PLAN_ORDER.filter((p) =>
    (planFeatures[p] || []).includes(feature.id)
  );
  const affectedTenantsCount = tenants.filter((t) =>
    includedPlans.includes(t.plan)
  ).length;

  // Match any per-tenant override key loosely or by feature id/slug
  const normalizedSlug = feature.id.replace(/^feat-/, "").replace(/-/g, "_");
  const overrideCount = tenants.filter((t) =>
    Object.keys(t.featureOverrides || {}).some(
      (k) => k === feature.id || k === normalizedSlug
    )
  ).length;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onUpdateFeature(feature.id, {
      name: name.trim(),
      description: description.trim(),
      category,
    });
  };

  return (
    <>
      <Drawer
        isOpen={Boolean(feature)}
        onClose={onClose}
        title={feature.name}
        description={`${feature.category} · ${feature.id}`}
        size="md"
      >
        <div className="space-y-5">
          {/* Impact Stats */}
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-button-sm bg-sunken/60 border border-border">
              <p className="text-muted">Plans</p>
              <p className="text-lg font-bold text-default tabular-nums mt-0.5">
                {includedPlans.length}
              </p>
            </div>
            <div className="p-3 rounded-button-sm bg-sunken/60 border border-border">
              <p className="text-muted">Tenants</p>
              <p className="text-lg font-bold text-default tabular-nums mt-0.5">
                {affectedTenantsCount}
              </p>
            </div>
            <div className="p-3 rounded-button-sm bg-sunken/60 border border-border">
              <p className="text-muted">Overrides</p>
              <p className="text-lg font-bold text-default tabular-nums mt-0.5">
                {overrideCount}
              </p>
            </div>
          </div>

          {/* Included Plans */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-default">Included in Plans</p>
            <div className="flex flex-wrap gap-1.5">
              {includedPlans.length > 0 ? (
                includedPlans.map((p) => (
                  <Lozenge key={p} appearance="subtle" variant="info" size="sm">
                    {plans[p].name}
                  </Lozenge>
                ))
              ) : (
                <Lozenge appearance="subtle" variant="neutral" size="sm">
                  Unassigned
                </Lozenge>
              )}
            </div>
          </div>

          {/* Edit Form */}
          <form onSubmit={handleSave} className="space-y-3 pt-3 border-t border-border">
            <Input
              label="Feature name"
              value={name}
              onChange={(e) => setName(e.target.value)}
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
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-input bg-surface border border-border-strong p-3 text-sm text-default focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="danger"
                size="sm"
                leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => setConfirmDelete(true)}
              >
                Delete feature
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                leftIcon={<Check className="w-3.5 h-3.5" />}
              >
                Save changes
              </Button>
            </div>
          </form>
        </div>
      </Drawer>

      <Modal isOpen={confirmDelete} onClose={() => setConfirmDelete(false)} size="sm">
        <ModalHeader
          title={`Delete "${feature.name}"?`}
          subtitle={`This removes the feature from ${includedPlans.length} plan(s) affecting ${affectedTenantsCount} tenant(s).`}
          onClose={() => setConfirmDelete(false)}
        />
        <ModalBody className="text-xs text-secondary">
          You can restore default catalog features later via Reset to defaults.
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              setConfirmDelete(false);
              onDeleteFeature(feature.id);
              onClose();
            }}
          >
            Delete Feature
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
