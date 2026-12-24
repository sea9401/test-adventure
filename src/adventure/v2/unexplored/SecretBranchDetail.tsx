"use client";

import { useState } from "react";
import { Compass } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { confirmGameAction } from "@/components/ui/gameDialog";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { secretBranchNode, secretBranchRefundCount, secretBranchState } from "@/adventure/data/v2/skillSecretBranch";
import { skillSecretTarget } from "@/adventure/data/v2/skillSecretTargets";
import { UNEXPLORED_POOL_BY_ID } from "@/adventure/data/v2/unexploredMonsterPools";
import { craftChoices, walletTotal } from "../skillSecrets/skillSecretViewModel";
import { SecretTargetDialog } from "./SecretTargetDialog";
import { SECRET_BRANCH_LOCK_TEXT, buildSecretBranchModel } from "./secretBranchModel";
import type { SecretBranchController } from "./useSecretBranch";

/** 고른 가지 칸의 상세: 효과, 필요한 탐색 포인트, 찍기·되돌리기, 표적, 그 무리의 대상 스킬. */
export function SecretBranchDetail({ controller, nodeId }: { controller: SecretBranchController; nodeId: string }) {
  const [targetOpen, setTargetOpen] = useState(false);
  const { view, busy, notice } = controller;
  const base = secretBranchNode(nodeId);
  if (!view || !base) return null;
  const model = buildSecretBranchModel(view.save, controller.presetIndex);
  const node = model.nodes.find((entry) => entry.id === nodeId)!;
  const pool = UNEXPLORED_POOL_BY_ID[node.poolId];
  const branch = secretBranchState(view.save, controller.presetIndex);
  const targetId = branch.targetOf(node.poolId);
  const refundCount = secretBranchRefundCount(view.save, controller.presetIndex, node.id);
  const refundCost = view.branch.refundGoldCost * refundCount;
  const canAffordRefund = walletTotal(view) >= refundCost;
  const targets = craftChoices(node.poolId, view.equippedSkillIds);

  async function refund() {
    const ok = await confirmGameAction({
      title: "가지 되돌리기",
      message: `골드 ${refundCost.toLocaleString("ko-KR")}을 내고 ${refundCount > 1 ? `${node.name}과 이 무리의 나머지 ${refundCount - 1}칸을 함께` : `${node.name}을`} 되돌립니다. 탐색 포인트 ${refundCount}${refundCount === 2 || refundCount === 4 ? "를" : "을"} 돌려받습니다.`,
      confirmLabel: "되돌리기",
      tone: "warning",
    });
    if (ok) await controller.refund(node.id);
  }

  return (
    <section aria-label="룬 가지 상세" className={`${SURFACE_CARD} space-y-3 p-4`}>
      <div className="flex items-center gap-2">
        <Compass size={22} className="shrink-0 text-teal-600 dark:text-teal-400" aria-hidden />
        <div className="min-w-0">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">룬 가지</p>
          <h2 className="font-bold">{node.name}</h2>
        </div>
      </div>
      <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-300">{node.description}</p>
      {node.state === "active" ? (
        <>
          {node.kind === "target" && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="font-semibold">{targetId ? `표적: ${skillSecretTarget(targetId)?.name ?? targetId}` : "표적을 고르지 않았습니다"}</p>
              <Button size="sm" variant="primary" disabled={busy} onClick={() => setTargetOpen(true)}>표적 고르기</Button>
            </div>
          )}
          <Button fullWidth variant="secondary" disabled={busy || !canAffordRefund} onClick={() => void refund()}>
            {refundCount > 1 ? `${refundCount}칸 ` : ""}되돌리기 · 골드 {refundCost.toLocaleString("ko-KR")}
          </Button>
          {!canAffordRefund && <p className="text-sm text-red-600 dark:text-red-400">골드가 모자랍니다.</p>}
        </>
      ) : (
        <>
          <p className="text-sm tabular-nums">남은 탐색 포인트 {model.progress.pointsLeft}</p>
          <Button fullWidth variant="primary" disabled={busy || node.state === "locked"} onClick={() => void controller.allocate(node.id)}>
            찍기 · 탐색 포인트 1
          </Button>
          {node.lockReason && <p className="text-sm font-medium text-amber-700 dark:text-amber-300">{SECRET_BRANCH_LOCK_TEXT[node.lockReason]}</p>}
        </>
      )}
      {notice && (
        <p role={notice.alert ? "alert" : "status"} className={`text-sm font-medium ${notice.alert ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-300"}`}>{notice.text}</p>
      )}
      <div className={`${SURFACE_INSET} space-y-1.5 p-3`}>
        <h3 className="text-sm font-bold">{pool.name}에서 룬이 나오는 스킬</h3>
        <ul aria-label={`${pool.name} 대상 스킬`} className="space-y-1 text-sm">
          {targets.map((target) => (
            <li key={target.targetId} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate">{target.name}</span>
              <span className="shrink-0 text-xs font-semibold">
                {target.targetId === targetId && <span className="text-teal-700 dark:text-teal-300">표적</span>}
                {target.targetId === targetId && target.equipped && " · "}
                {target.equipped && <span className="text-selected">장착 중</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {targetOpen && (
        <SecretTargetDialog
          poolId={node.poolId}
          equippedSkillIds={view.equippedSkillIds}
          currentTargetId={targetId}
          busy={busy}
          onPick={(next) => {
            setTargetOpen(false);
            void controller.setTarget(node.poolId, next);
          }}
          onClose={() => setTargetOpen(false)}
        />
      )}
    </section>
  );
}
