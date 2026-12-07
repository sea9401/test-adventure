"use client";

import { LockSimple, Medal } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { LIFE_MAJOR_PRODUCTS } from "../lifeMajorProducts";
import { LIFE_MAJOR_CHANGE_COOLDOWN_MS, LIFE_RECORD_PATH } from "../lifeMajorRules";
import {
  COOKING_BUFF_DURATION_MS,
  COOKING_SIGNATURE_DURATION_MULTIPLIER,
  cookingEffectText,
  scaleCookingEffect,
  type CookingFoodDefinition,
  type CookingFoodId,
} from "./foodShared";
import type { CookingMutation, CookingResponse } from "./clientTypes";

const COOLDOWN_DAYS = LIFE_MAJOR_CHANGE_COOLDOWN_MS / 86_400_000;
const HOUR_MS = 3_600_000;
const SIGNATURE_HOURS = (COOKING_BUFF_DURATION_MS * COOKING_SIGNATURE_DURATION_MULTIPLIER) / HOUR_MS;

// 명장으로 만들기 전후의 효과. 명장 산물은 귀한데 얼마나 오르는지 미리 볼 수 없었다(건의 #899).
// 상한에 걸린 요리는 수치가 그대로라 그 점도 알린다.
function signaturePreview(food: CookingFoodDefinition) {
  const before = cookingEffectText(food.effect);
  const after = cookingEffectText(
    scaleCookingEffect(food.recipe.effect, {
      quality: "signature",
      originator: food.originator,
      specialtyBonusPct: food.specialtyBonusPct,
    }),
  );
  return { before, after, beforeHours: food.durationMs / HOUR_MS, unchanged: before === after };
}

// 잠겨 있을 때 지금 상태와 여는 방법. 부전공은 단계가 충분해도 만들 수 없다.
function lockedMessage({ role, stage }: CookingResponse["signature"]): string {
  if (role === "minor") {
    return `지금 요리는 부전공(명장 ${stage}단계)입니다. ${LIFE_RECORD_PATH}에서 요리를 주전공으로 바꾸면 쌓은 명장 단계가 그대로 적용됩니다. 전공을 바꾸면 ${COOLDOWN_DAYS}일 동안 다시 바꿀 수 없습니다.`;
  }
  if (role === "major") {
    return `지금 요리 주전공 명장 ${stage}단계입니다. 요리 Lv.100 이후 쌓이는 경험치로 단계가 오릅니다.`;
  }
  return `${LIFE_RECORD_PATH}에서 Lv.100을 달성한 생활 중 주전공을 고를 수 있습니다.`;
}

// 명장 요리 — 요리 주전공 명장 3단계 이상. 보유 걸작 1 + 명장 작물(해산물 분야는 명장 어획) 1로
// 같은 레시피의 명장 요리를 만든다. 명장 요리는 효과가 더 크고 지속시간이 2배다.
export function CookingSignaturePanel({ data, busy, mutate }: {
  data: CookingResponse;
  busy: boolean;
  mutate: CookingMutation;
}) {
  const masterpieces = Object.entries(data.cookingFoods).flatMap(([id, count]) => {
    const food = data.cookingFoodDefinitions[id as CookingFoodId];
    return food && food.quality === "masterpiece" && (count ?? 0) > 0
      ? [{ id: id as CookingFoodId, food, count: count ?? 0 }]
      : [];
  });

  return (
    <section className={`${SURFACE_CARD} space-y-3 p-4`}>
      <div>
        <h2 className="flex items-center gap-1.5 font-bold text-zinc-900 dark:text-zinc-100">
          <Medal size={20} weight="duotone" className="text-amber-500" aria-hidden />
          명장 요리
        </h2>
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
          걸작 요리 1개와 명장 산물 1개로 효과가 더 크고 {SIGNATURE_HOURS}시간 지속되는 명장 요리를 만듭니다.
        </p>
        {data.signature.unlocked && (
          <p data-testid="signature-products" className="mt-1 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            보유한 명장 산물: {LIFE_MAJOR_PRODUCTS.farming.name}{" "}
            {data.signature.products.crop.toLocaleString("ko-KR")}개 · {LIFE_MAJOR_PRODUCTS.fishing.name}{" "}
            {data.signature.products.catch.toLocaleString("ko-KR")}개
          </p>
        )}
      </div>
      {!data.signature.unlocked ? (
        <EmptyState
          icon={<LockSimple size={28} weight="duotone" aria-hidden />}
          title={`요리 주전공 명장 ${data.signature.requiredStage}단계부터 만들 수 있습니다`}
          message={lockedMessage(data.signature)}
        />
      ) : masterpieces.length === 0 ? (
        <EmptyState
          icon={<Medal size={28} weight="duotone" aria-hidden />}
          title="보유한 걸작 요리가 없습니다"
          message="연구실에서 요리를 만들다 걸작이 나오면 여기서 명장 요리로 만들 수 있습니다."
        />
      ) : (
        <ul className="space-y-2">
          {masterpieces.map(({ id, food, count }) => {
            const seafood = food.recipe.field === "seafood";
            const product = seafood ? LIFE_MAJOR_PRODUCTS.fishing : LIFE_MAJOR_PRODUCTS.farming;
            const heldProduct = seafood ? data.signature.products.catch : data.signature.products.crop;
            const preview = signaturePreview(food);
            return (
              <li key={id} data-testid={`signature-${id}`} className={`${SURFACE_INSET} flex items-center gap-3 p-3`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{food.name}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    걸작 {count}개 보유 · {product.name} 1개 사용 ({heldProduct}개 보유)
                  </p>
                  <p data-testid="signature-before" className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                    <span className="font-semibold">지금</span> {preview.before} · {preview.beforeHours}시간
                  </p>
                  <p data-testid="signature-after" className="text-xs text-amber-700 dark:text-amber-300">
                    <span className="font-semibold">명장</span> {preview.after} · {SIGNATURE_HOURS}시간
                  </p>
                  {preview.unchanged && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      효과 수치는 같고 지속 시간만 늘어납니다.
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  className="shrink-0"
                  disabled={busy || heldProduct < 1}
                  onClick={() => void mutate({ action: "signature", foodId: id })}
                >
                  명장 요리로
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
