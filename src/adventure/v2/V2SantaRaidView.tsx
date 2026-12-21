"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import {
  FAKE_SANTA_IMAGE,
  SANTA_RAID_DAILY_ATTACKS,
  SANTA_RAID_FIRST_STAGE_HP_EOK,
  SANTA_RAID_SACKS_PER_KILL,
  SANTA_RAID_STAGE_STEP_HP_EOK,
  type SantaRaidAttackResult,
  type SantaRaidState,
} from "@/adventure/data/v2/santaRaid";
import {
  SANTA_GIFT_SACK_IMAGE,
  SANTA_GIFT_SACK_POTIONS,
  santaGiftBonusOdds,
} from "@/adventure/data/v2/santaGiftSack";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { SURFACE_ACCENT, SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { useGameIdentityState } from "./GameStateProvider";
import { ReplayBattleScene } from "./ReplayBattleScene";
import { useSantaRaid } from "./useSantaRaid";

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  hour: "numeric",
  hourCycle: "h23",
});
const dayFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
});
const count = (value: number) => value.toLocaleString("ko-KR");
const EOK = 100_000_000;

/** 큰 체력·피해를 만·억 단위로 줄여 적는다. 좁은 칸에서 숫자가 두 줄로 꺾이지 않게 한다. */
export function santaRaidAmount(value: number): string {
  if (value < 10_000) return count(value);
  if (value < EOK) return `${count(Math.floor(value / 10_000))}만`;
  const eok = Math.floor((value / EOK) * 10) / 10;
  return `${eok.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}억`;
}

export function V2SantaRaidView() {
  const { state, busy, notice, lastAttack, load, attack } = useSantaRaid();
  const { viewerGender, viewerName, playerSubtitle } = useGameIdentityState();
  return (
    <div className={`${SURFACE_CARD} space-y-4 p-3`}>
      {notice && <StatusBanner tone={notice.tone}>{notice.text}</StatusBanner>}
      {!state ? (
        <Card className="space-y-3 text-sm">
          <p>{notice ? "이벤트 정보를 확인할 수 없습니다." : "가짜 산타 토벌을 불러오는 중…"}</p>
          {notice && <Button onClick={() => void load()}>다시 시도</Button>}
        </Card>
      ) : (
        <SantaRaidContent
          state={state}
          busy={busy}
          onAttack={() => void attack()}
          lastAttack={lastAttack}
          replay={
            lastAttack && (
              <ReplayBattleScene
                payload={lastAttack.replay}
                startPlayerHp={lastAttack.replay.playerMaxHp}
                playerName={viewerName}
                gender={viewerGender}
                exp={0}
                maxExp={1}
                playerSubtitle={playerSubtitle}
                logTitle="가짜 산타 전투 로그"
              />
            )
          }
        />
      )}
    </div>
  );
}

export function SantaRaidContent({
  state,
  busy,
  onAttack,
  lastAttack,
  replay,
}: {
  state: SantaRaidState;
  busy: boolean;
  onAttack: () => void;
  lastAttack?: SantaRaidAttackResult | null;
  replay?: ReactNode;
}) {
  const { raid, phase, startsAt, endsAt } = state;
  const active = phase === "active";
  const hpPercent = Math.max(0, Math.min(100, (raid.hp / raid.maxHp) * 100));
  return (
    <>
      <Card padding="md" className="space-y-4">
        <SectionHeading
          title="가짜 산타 토벌"
          right={
            <span className="text-xs text-zinc-600 dark:text-zinc-300">
              {dateFormat.format(startsAt)} ~ {dayFormat.format(endsAt - 1)} 밤
            </span>
          }
        />
        {phase !== "active" && (
          <StatusBanner tone="info">
            {phase === "pending"
              ? `${dateFormat.format(startsAt)}에 시작합니다.`
              : "가짜 산타 토벌이 끝났습니다. 받은 선물 주머니는 우편함과 가방에서 확인해 주세요."}
          </StatusBanner>
        )}
        <div className={`${SURFACE_INSET} space-y-3 rounded-xl p-4 text-center`}>
          <Image
            src={FAKE_SANTA_IMAGE}
            alt="선물 주머니를 메고 달아나는 가짜 산타"
            width={512}
            height={512}
            sizes="(max-width: 640px) 208px, 256px"
            className="mx-auto aspect-square w-52 max-w-full object-contain sm:w-64"
          />
          <p className="font-bold">{raid.stage}단계 가짜 산타</p>
          <div
            role="progressbar"
            aria-label="가짜 산타 남은 체력"
            aria-valuemin={0}
            aria-valuemax={raid.maxHp}
            aria-valuenow={raid.hp}
            className="h-3 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
          >
            <div
              className="h-full rounded-full bg-rose-600 dark:bg-rose-400"
              style={{ width: `${hpPercent}%` }}
            />
          </div>
          <p className="text-sm tabular-nums">
            {santaRaidAmount(raid.hp)} / {santaRaidAmount(raid.maxHp)}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center text-sm">
          <div className={`${SURFACE_INSET} rounded-xl p-2`}>
            <dt className="text-xs text-zinc-600 dark:text-zinc-300">참여자</dt>
            <dd className="font-bold tabular-nums">{count(raid.participantCount)}명</dd>
          </div>
          <div className={`${SURFACE_INSET} rounded-xl p-2`}>
            <dt className="text-xs text-zinc-600 dark:text-zinc-300">내 누적 피해</dt>
            <dd className="font-bold tabular-nums">{santaRaidAmount(raid.myDamage)}</dd>
          </div>
          <div className={`${SURFACE_INSET} rounded-xl p-2`}>
            <dt className="text-xs text-zinc-600 dark:text-zinc-300">받은 주머니</dt>
            <dd className="font-bold tabular-nums">{count(raid.sacksEarned)}개</dd>
          </div>
        </dl>
        <Button
          variant="primary"
          fullWidth
          disabled={!active || raid.attacksRemaining === 0 || busy}
          loading={busy}
          onClick={onAttack}
        >
          {raid.attacksRemaining === 0
            ? "오늘 공격 완료"
            : `공격 · 오늘 ${raid.attacksRemaining}/${SANTA_RAID_DAILY_ATTACKS}회 남음`}
        </Button>
        <p className="text-center text-xs text-zinc-600 dark:text-zinc-300">
          스태미나와 지금 HP·MP는 쓰지 않습니다. 공격 횟수는 매일 0시에 다시 찹니다.
        </p>
      </Card>

      {lastAttack && (
        <Card className="space-y-2" aria-live="polite">
          <h3 className="font-bold">공격 결과</h3>
          <p className="text-sm tabular-nums">
            {count(lastAttack.damageDealt)} 피해
            {lastAttack.stagesCleared > 0 && ` · ${lastAttack.stagesCleared}단계 처치`}
          </p>
          {lastAttack.sacksGranted > 0 && (
            <p className="text-sm">
              산타의 선물 주머니 {lastAttack.sacksGranted}개가 우편함에 도착했습니다.
            </p>
          )}
        </Card>
      )}
      {replay}

      <Card padding="md" className="space-y-3">
        <SectionHeading title="산타의 선물 주머니" as="h3" />
        <div className={`${SURFACE_ACCENT} flex items-center gap-3 rounded-xl p-3 text-sm leading-6`}>
          <Image
            src={SANTA_GIFT_SACK_IMAGE}
            alt=""
            width={96}
            height={96}
            className="h-16 w-16 shrink-0 object-contain"
          />
          <p>
            가짜 산타를 한 번 처치할 때마다, 한 번이라도 공격한 모험가 모두에게 주머니{" "}
            <strong>{SANTA_RAID_SACKS_PER_KILL}개</strong>를 우편으로 보냅니다. 늦게 참여해도 그전에
            처치된 단계 몫을 첫 공격 때 한꺼번에 받습니다.
          </p>
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          체력은 {SANTA_RAID_FIRST_STAGE_HP_EOK}억에서 시작해 단계마다 {SANTA_RAID_STAGE_STEP_HP_EOK}
          억씩 늘어납니다. 길드와 관계없이 모두 같은 산타를 공격합니다.
        </p>
        <details className={`${SURFACE_INSET} rounded-xl p-3 text-sm`}>
          <summary className="cursor-pointer font-medium">주머니에서 나오는 것</summary>
          <p className="mt-2">
            가방에서 열면 스태미나 회복약 {SANTA_GIFT_SACK_POTIONS}개와 아래 보상 중 하나를 받습니다.
          </p>
          <ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-700">
            {santaGiftBonusOdds().map((entry) => (
              <li key={entry.label} className="flex items-center justify-between gap-3 py-1.5">
                <span className="min-w-0">{entry.label}</span>
                <span className="shrink-0 tabular-nums text-zinc-600 dark:text-zinc-300">
                  {entry.percent.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">
            칭호를 이미 가졌다면 칭호 대신 다른 보상이 나옵니다. 주머니는 이벤트가 끝난 뒤에도 열 수
            있습니다.
          </p>
        </details>
      </Card>
    </>
  );
}
