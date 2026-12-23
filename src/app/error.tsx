"use client";

import {
  RecoveryPage,
  type RecoveryBoundaryProps,
} from "@/components/errors/RecoveryPage";

export default function ErrorPage(props: RecoveryBoundaryProps) {
  return <RecoveryPage {...props} />;
}
