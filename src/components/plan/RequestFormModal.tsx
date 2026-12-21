"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Mail, Send } from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useCMDB } from "@/context/cmdb-context";
import { SALES_EMAIL } from "@/lib/plan/constants";
import type { CatalogFeature } from "@/lib/platform/catalog";
import { PLAN_ORDER } from "@/lib/platform/plans";
import type { TenantPlan } from "@/lib/platform/types";
import type {
  CreateCustomerRequestInput,
  CustomerRequest,
  CustomerRequestPriority,
  CustomerRequestType,
} from "@/lib/plan/requests-store";

interface RequestFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string;
  tenantName: string;
  currentPlanName: string;
  features: CatalogFeature[];
  defaultType?: CustomerRequestType;
  defaultFeatureKey?: string;
  defaultTitle?: string;
  onSubmitRequest: (input: CreateCustomerRequestInput) => CustomerRequest;
  onSubmitted?: (created: CustomerRequest) => void;
}

export function RequestFormModal({
  isOpen,
  onClose,
  tenantId,
  tenantName,
  currentPlanName,
  features,
  defaultType = "add_feature",
  defaultFeatureKey = "",
  defaultTitle = "",
  onSubmitRequest,
  onSubmitted,
}: RequestFormModalProps) {
  const { session, showToast } = useCMDB();

  const [type, setType] = useState<CustomerRequestType>(defaultType);
  const [featureKey, setFeatureKey] = useState(defaultFeatureKey);
  const [targetPlan, setTargetPlan] = useState<TenantPlan>("mid");
  const [title, setTitle] = useState(defaultTitle);
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState<CustomerRequestPriority>("normal");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setType(defaultType);
    setFeatureKey(defaultFeatureKey);
    setTargetPlan("mid");
    setTitle(defaultTitle);
    setMessage("");
    setPriority("normal");
    setContactName(session?.name || "");
    setContactEmail(session?.email || "");
    setError(null);
  }, [isOpen, defaultType, defaultFeatureKey, defaultTitle, session?.name, session?.email]);

  const showFeaturePicker = type === "add_feature" || type === "upgrade_plan";

  const mailSubject = `[ZenOps Request] ${title.trim() || type.replace(/_/g, " ")} — ${tenantName} (${currentPlanName})`;
  const mailBody = [
    `Organization: ${tenantName}`,
    `Current Plan: ${currentPlanName}`,
    `Request Type: ${type.replace(/_/g, " ")}`,
    featureKey ? `Feature: ${featureKey}` : null,
    type === "upgrade_plan" ? `Target Plan: ${targetPlan}` : null,
    `Priority: ${priority}`,
    `Contact: ${contactName} <${contactEmail}>`,
    "",
    "Details:",
    message.trim() || "(No additional details provided)",
  ]
    .filter((l): l is string => l !== null)
    .join("\n");

  const mailtoHref = `mailto:${SALES_EMAIL}?subject=${encodeURIComponent(
    mailSubject
  )}&body=${encodeURIComponent(mailBody)}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 3) {
      setError("Please enter a concise title (at least 3 characters).");
      return;
    }
    if (message.trim().length < 10) {
      setError("Please describe your request (at least 10 characters).");
      return;
    }
    if (!contactName.trim() || !contactEmail.trim()) {
      setError("Contact name and email are required.");
      return;
    }

    const created = onSubmitRequest({
      tenantId,
      tenantName,
      type,
      featureKey: showFeaturePicker && featureKey ? featureKey : undefined,
      targetPlan: type === "upgrade_plan" ? targetPlan : undefined,
      title: title.trim(),
      message: message.trim(),
      priority,
      contactName: contactName.trim(),
      contactEmail: contactEmail.trim(),
      actor: session?.name || contactName.trim(),
    });

    showToast("success", "Request submitted", `${created.id} — ${created.title}`);
    onClose();
    onSubmitted?.(created);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg">
      <ModalHeader
        title="Request a Feature or Customization"
        subtitle={`Submit a workspace request for ${tenantName} (${currentPlanName}).`}
        onClose={onClose}
      />

      <form onSubmit={handleSubmit}>
        <ModalBody className="space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-input bg-danger-bg border border-danger/30 text-xs text-danger flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Request type"
              value={type}
              onChange={(e) => setType(e.target.value as CustomerRequestType)}
            >
              <option value="add_feature">Add a feature</option>
              <option value="upgrade_plan">Upgrade my plan</option>
              <option value="custom_development">Custom development</option>
              <option value="other">Other</option>
            </Select>

            <Select
              label="Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as CustomerRequestPriority)}
            >
              <option value="normal">Normal</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>

          {showFeaturePicker && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Catalog feature (optional)"
                value={featureKey}
                onChange={(e) => setFeatureKey(e.target.value)}
              >
                <option value="">Select a feature...</option>
                {features.map((f) => (
                  <option key={f.id} value={f.key}>
                    {f.name} ({f.category})
                  </option>
                ))}
              </Select>

              {type === "upgrade_plan" && (
                <Select
                  label="Target plan"
                  value={targetPlan}
                  onChange={(e) => setTargetPlan(e.target.value as TenantPlan)}
                >
                  {PLAN_ORDER.filter((p) => p !== "small").map((p) => (
                    <option key={p} value={p}>
                      {p === "mid" ? "Mid-level" : "Enterprise"}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          )}

          <Input
            label="Title"
            placeholder="e.g. Enable custom ServiceNow connector"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-secondary">
              Description <span className="text-danger">*</span>
            </label>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Explain your use case, expected CI volume, or timeline..."
              className="w-full px-3 py-2 rounded-input bg-surface border border-border-strong text-sm text-default placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Contact name"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
            />
            <Input
              label="Contact email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
          </div>
        </ModalBody>

        <ModalFooter>
          <a
            href={mailtoHref}
            className="mr-auto inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            <Mail className="w-3.5 h-3.5" />
            Email sales instead
          </a>

          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" leftIcon={<Send className="w-3.5 h-3.5" />}>
            Submit request
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
