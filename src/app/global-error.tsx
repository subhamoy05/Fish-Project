"use client";

import {
  RecoveryPage,
  type RecoveryBoundaryProps,
} from "@/components/errors/RecoveryPage";

export default function GlobalError(props: RecoveryBoundaryProps) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        <title>RojFresh | Recovery</title>
        <RecoveryPage {...props} />
      </body>
    </html>
  );
}
