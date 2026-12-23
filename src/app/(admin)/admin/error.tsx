"use client";

import {
  RecoveryPage,
  type RecoveryBoundaryProps,
} from "@/components/errors/RecoveryPage";

export default function AdminError(props: RecoveryBoundaryProps) {
  return <RecoveryPage {...props} />;
}
