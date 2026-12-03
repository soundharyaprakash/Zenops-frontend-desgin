"use client";

import React from "react";
import { Modal } from "@/components/ui/Modal";
import { CIBulkUpload } from "./CIBulkUpload";

interface CIBulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function CIBulkUploadModal({ isOpen, onClose, onSuccess }: CIBulkUploadModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Bulk Import Configuration Items"
      description="Upload any file (.xlsx, .xls, .ods, .csv, .tsv, .json, .yaml, .xml, .txt) or paste data to batch create CIs in the CMDB."
      maxWidth="4xl"
    >
      <CIBulkUpload
        onSuccess={() => {
          if (onSuccess) onSuccess();
          onClose();
        }}
        onCancel={onClose}
      />
    </Modal>
  );
}
