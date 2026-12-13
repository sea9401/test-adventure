import { requireCronAuth } from "@/lib/server/cronAuth";
import { runGooglePlayBillingMaintenance } from "@/lib/server/googlePlayBilling";
import { readGooglePlayBillingConfig } from "@/lib/server/googlePlayConfig";
import { sendOpsAlert } from "@/lib/server/opsAlert";

// 한 시간마다 실행한다(deploy/crontab.txt).
// 1) 지급은 했지만 Google 소비 처리가 안 된 구매를 다시 소비한다. 3일 안에 못 하면 Google이
//    자동 환불하므로 48시간이 지나면 운영 알림을 보낸다.
// 2) Google에서 환불·취소·차지백된 구매의 남은 코인을 회수한다.
function settled<T>(result: PromiseSettledResult<T>): T | { error: string } {
  if (result.status === "fulfilled") return result.value;
  return {
    error: result.reason instanceof Error ? result.reason.message : "unknown_error",
  };
}

export async function POST(req: Request): Promise<Response> {
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;

  const config = readGooglePlayBillingConfig();
  if (!config) return Response.json({ ok: true, skipped: true });

  const { consume, voided } = await runGooglePlayBillingMaintenance(config);

  if (consume.status === "fulfilled" && consume.value.staleOrderIds.length > 0) {
    await sendOpsAlert("Google Play 결제 소비 처리가 48시간 넘게 실패하고 있습니다", {
      orderIds: consume.value.staleOrderIds,
      note: "구매 후 3일 안에 소비하지 못하면 Google이 자동 환불합니다.",
    });
  }
  if (voided.status === "fulfilled" && voided.value.reviewRequired > 0) {
    await sendOpsAlert("Google Play에서 환불된 결제 중 이미 쓴 코인이 있습니다", {
      reviewRequired: voided.value.reviewRequired,
      note: "관리자 결제 화면에서 확인 필요 주문을 검토해 주세요.",
    });
  }

  const ok = consume.status === "fulfilled" && voided.status === "fulfilled";
  return Response.json(
    { ok, consume: settled(consume), voided: settled(voided) },
    { status: ok ? 200 : 500 },
  );
}
