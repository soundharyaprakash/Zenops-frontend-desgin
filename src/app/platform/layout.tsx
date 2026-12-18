import type { Metadata } from "next";
import { PlatformLayoutGate } from "@/components/platform/PlatformLayoutGate";

export const metadata: Metadata = {
  title: "ZenOps Control Plane",
  description: "ZenOps Platform Administration Control Plane",
};

export default function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <PlatformLayoutGate>{children}</PlatformLayoutGate>;
}
