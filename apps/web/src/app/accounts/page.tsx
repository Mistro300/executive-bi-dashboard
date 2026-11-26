"use client";

import React, { useCallback, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ChurnReason } from "@novacloud/shared-contracts";
import { AccountsTable } from "@/features/accounts-table/AccountsTable";
import { AccountDetailPanel } from "@/features/accounts-table/AccountDetailPanel";
import { AccountDetailDrawer } from "@/features/accounts-table/AccountDetailDrawer";

export default function AccountsExplorerPage() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [selectedCustomerKey, setSelectedCustomerKey] = useState<number | null>(null);
  const [drawerCustomerKey, setDrawerCustomerKey] = useState<number | null>(null);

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

  const handleFirstLoaded = useCallback((firstKey: number) => {
    setSelectedCustomerKey((prev) => prev ?? firstKey);
  }, []);

  return (
    <>
      {/* Split Master-Detail Layout matching Mockups 4 & 8 */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <AccountsTable
            movementFilter={movementFilter}
            churnReasonFilter={rawReason ?? undefined}
            onClearExternalFilter={clearSubFilters}
            pageSize={15}
            selectedCustomerKey={selectedCustomerKey}
            onSelectAccount={(ck) => setSelectedCustomerKey(ck)}
            onFirstAccountLoaded={handleFirstLoaded}
          />
        </div>

        <div className="xl:col-span-4">
          <AccountDetailPanel
            customerKey={selectedCustomerKey}
            onExpandDrawer={(ck) => setDrawerCustomerKey(ck)}
          />
        </div>
      </div>

      <AccountDetailDrawer
        customerKey={drawerCustomerKey}
        onClose={() => setDrawerCustomerKey(null)}
      />
    </>
  );
}
