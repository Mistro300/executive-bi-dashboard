"use client";

import React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ChurnReason } from "@novacloud/shared-contracts";
import { AccountsTable } from "@/features/accounts-table/AccountsTable";

export default function AccountsExplorerPage() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const rawMovement = searchParams.get("movement");
  const movementFilter =
    rawMovement === "expansion" ||
    rawMovement === "contraction" ||
    rawMovement === "churned"
      ? rawMovement
      : "all";

  const rawReason = searchParams.get("churn_reason") as ChurnReason | null;

  const clearSubFilters = () => {
    const usp = new URLSearchParams(searchParams.toString());
    usp.delete("movement");
    usp.delete("churn_reason");
    router.replace(`${pathname}?${usp.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-4">
      <AccountsTable
        movementFilter={movementFilter}
        churnReasonFilter={rawReason ?? undefined}
        onClearExternalFilter={clearSubFilters}
        pageSize={25}
      />
    </div>
  );
}
