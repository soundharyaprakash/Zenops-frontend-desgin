"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, Mail } from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useCMDB } from "@/context/cmdb-context";
import {
  CONTACT_TOPICS,
  SALES_EMAIL,
  type ContactSalesTopic,
} from "@/lib/plan/constants";

interface ContactSalesModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantName: string;
  currentPlanName: string;
  defaultTopic?: ContactSalesTopic;
  prefilledSubjectNote?: string;
}

export function ContactSalesModal({
  isOpen,
  onClose,
  tenantName,
  currentPlanName,
  defaultTopic = "Upgrade",
  prefilledSubjectNote = "",
}: ContactSalesModalProps) {
  const { session, showToast } = useCMDB();
  const [topic, setTopic] = useState<ContactSalesTopic>(defaultTopic);
  const [replyEmail, setReplyEmail] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTopic(defaultTopic);
    setReplyEmail(session?.email || "");
    setMessage(prefilledSubjectNote);
    setCopied(false);
  }, [isOpen, defaultTopic, prefilledSubjectNote, session?.email]);

  const mailSubject = `[ZenOps Sales] ${topic} — ${tenantName} (${currentPlanName})`;
  const mailBody = [
    `Organization: ${tenantName}`,
    `Current Plan: ${currentPlanName}`,
    `Topic: ${topic}`,
    replyEmail.trim() ? `Reply-To: ${replyEmail.trim()}` : null,
    "",
    "Message:",
    message.trim() || "(No additional details provided)",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  const mailtoHref = `mailto:${SALES_EMAIL}?subject=${encodeURIComponent(
    mailSubject
  )}&body=${encodeURIComponent(mailBody)}`;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SALES_EMAIL);
      setCopied(true);
      showToast("info", "Email copied", SALES_EMAIL);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast("info", "Sales email", SALES_EMAIL);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="md">
      <ModalHeader
        title="Contact ZenOps Sales"
        subtitle={`Reach our team at ${SALES_EMAIL} regarding ${tenantName}.`}
        onClose={onClose}
      />

      <ModalBody className="space-y-4">
        <div className="p-3 rounded-card bg-sunken/60 border border-border flex items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-muted">Sales desk: </span>
            <span className="font-mono font-semibold text-default">{SALES_EMAIL}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCopyEmail}
            leftIcon={copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
          >
            {copied ? "Copied" : "Copy email"}
          </Button>
        </div>

        <Select
          label="Topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value as ContactSalesTopic)}
        >
          {CONTACT_TOPICS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>

        <Input
          label="Reply-to email"
          type="email"
          placeholder="you@company.com"
          value={replyEmail}
          onChange={(e) => setReplyEmail(e.target.value)}
        />

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-secondary">
            Message
          </label>
          <textarea
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tell us about your CI volume, compliance needs, or add-ons..."
            className="w-full px-3 py-2 rounded-input bg-surface border border-border-strong text-sm text-default placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary resize-none"
          />
        </div>
      </ModalBody>

      <ModalFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <a
          href={mailtoHref}
          onClick={() => {
            showToast("success", "Email draft opened", `Prepared message to ${SALES_EMAIL}`);
            onClose();
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-button bg-primary text-white text-sm font-semibold hover:opacity-95 transition-opacity"
        >
          <Mail className="w-4 h-4" />
          Send email
        </a>
      </ModalFooter>
    </Modal>
  );
}
