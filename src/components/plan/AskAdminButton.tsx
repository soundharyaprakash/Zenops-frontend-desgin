"use client";

import React from "react";
import { Lock } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";

interface AskAdminButtonProps {
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
  className?: string;
  tooltip?: string;
}

export function AskAdminButton({
  size = "sm",
  variant = "outline",
  className,
  tooltip = "Only a CMDB Administrator (plan.manage) can perform this action.",
}: AskAdminButtonProps) {
  return (
    <Tooltip content={tooltip}>
      <span className="inline-flex">
        <Button
          type="button"
          variant={variant}
          size={size}
          disabled
          leftIcon={<Lock className="w-3.5 h-3.5" />}
          className={className}
        >
          Ask your admin
        </Button>
      </span>
    </Tooltip>
  );
}
