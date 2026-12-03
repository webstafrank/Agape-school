"use client";

import { useCallback } from "react";
import { financeApi } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { useSetupProgress } from "@/lib/useSetupProgress";
import { AsyncView } from "./AsyncView";
import { FeeItemsManager } from "./FeeItemsManager";
import { FeeSetupSteps } from "./FeeSetupSteps";

const loadItems = () => financeApi.feeItems();

/** Fee items page: setup steps, then the item manager. */
export function FeeItemsSetup() {
  const items = useApi(loadItems);
  const progress = useSetupProgress();
  const reloadProgress = progress.reload;
  const onChanged = useCallback(() => reloadProgress(), [reloadProgress]);
  return (
    <>
      <FeeSetupSteps state={progress} current="items" />
      <AsyncView state={items} reload={items.reload}>
        {(list) => <FeeItemsManager initial={list} onChanged={onChanged} />}
      </AsyncView>
    </>
  );
}
