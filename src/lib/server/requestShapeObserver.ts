import "server-only";

import {
  createShapeCounter,
  observeHeaderRule,
  type RequestShapeRules,
  type ShapeCounterReport,
} from "@/lib/requestShapeProfile";
import { clientIpFromRequest, recordAbuseEventSoon } from "@/lib/server/abuseLog";
import { recordOpsSignal } from "@/lib/server/opsAlert";
import { readRequestShapeRules } from "@/lib/server/opsSettings";

// 요청 모양 관찰의 서버 쪽 — 운영 설정의 규칙으로 세고, 기준에 닿으면 이상 행동 기록과
// 운영 알림을 남긴다. 응답·보상·판정에는 관여하지 않는다(기록 전용).

const ACTION = "v2:request-profile";
const DAY_MS = 24 * 60 * 60_000;

type RequestShapeSignal = "unexpected_origin" | "rejected_claim_repeat";

// 운영 환경은 단일 프로세스라 메모리 계수로 충분하다. 재시작하면 처음부터 다시 센다.
const counter = createShapeCounter();

// 사냥처럼 잦은 요청마다 설정을 다시 읽지 않도록 잠깐 기억한다. 설정을 바꾸면 이 시간
// 안에 반영된다.
const RULES_TTL_MS = 30_000;
let rememberedRules: { rules: RequestShapeRules; expiresAt: number } | null = null;

async function currentRules(): Promise<RequestShapeRules> {
  const now = Date.now();
  if (rememberedRules && now < rememberedRules.expiresAt) {
    return rememberedRules.rules;
  }
  const rules = await readRequestShapeRules();
  rememberedRules = { rules, expiresAt: now + RULES_TTL_MS };
  return rules;
}

export function resetRequestShapeObserverForTests() {
  counter.clear();
  rememberedRules = null;
}

function report(args: {
  userId: string;
  ip: string | null;
  signal: RequestShapeSignal;
  route?: string;
  reached: ShapeCounterReport;
}) {
  const detail = {
    ...(args.route ? { route: args.route } : {}),
    count: args.reached.count,
    samples: args.reached.samples,
  };
  recordAbuseEventSoon({
    userId: args.userId,
    ip: args.ip,
    action: ACTION,
    reason: args.signal,
    detail,
  });
  // 계정당 하루 한 번만 알린다. 같은 날 다른 신호가 더 잡혀도 기록만 남는다.
  recordOpsSignal({
    key: `abuse:request-profile:${args.userId}`,
    alertType: "abuse.request_profile",
    label: "request profile signal",
    threshold: 1,
    windowMs: DAY_MS,
    detail: {
      action: ACTION,
      userId: args.userId,
      signal: args.signal,
      // count 는 알림 모듈이 알림 횟수로 덮어쓰므로 쌓인 요청 수는 다른 이름으로 싣는다.
      observedCount: args.reached.count,
    },
  });
}

/** 요청 머리말이 설정된 모양과 다른 요청을 계정별로 센다. */
export async function observeRequestShape(
  req: Request,
  userId: string,
  route: string,
): Promise<void> {
  try {
    const rules = await currentRules();
    for (const rule of rules.headerRules) {
      if (rule.route !== route) continue;
      const seen = observeHeaderRule(rule, req.headers);
      if (!seen.mismatch) continue;
      const reached = counter.hit(
        `origin:${rule.route}:${rule.header}:${userId}`,
        rule.minPerDay,
        Date.now(),
        seen.sample,
      );
      if (!reached) continue;
      report({
        userId,
        ip: clientIpFromRequest(req),
        signal: "unexpected_origin",
        route,
        reached,
      });
    }
  } catch (e) {
    console.error("[requestShape] 요청 관찰 실패", route, e);
  }
}

export function observeRequestShapeSoon(
  req: Request,
  userId: string,
  route: string,
): void {
  void observeRequestShape(req, userId, route);
}

/** 받을 것이 없는데 들어온 수령 요청을 계정별로 센다. */
export async function noteRejectedClaim(entry: {
  userId: string;
  source: string;
  error: string;
}): Promise<void> {
  try {
    const rules = await currentRules();
    if (!rules.rejectedClaims) return;
    const reached = counter.hit(
      `rejected:${entry.userId}`,
      rules.rejectedClaims.minPerDay,
      Date.now(),
      `${entry.source}:${entry.error}`.slice(0, 80),
    );
    if (!reached) return;
    report({
      userId: entry.userId,
      ip: null,
      signal: "rejected_claim_repeat",
      reached,
    });
  } catch (e) {
    console.error("[requestShape] 거절 반복 관찰 실패", entry.source, e);
  }
}

export function noteRejectedClaimSoon(entry: {
  userId: string;
  source: string;
  error: string;
}): void {
  void noteRejectedClaim(entry);
}
