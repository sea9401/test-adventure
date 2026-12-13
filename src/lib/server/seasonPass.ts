import "server-only";

import {
  mergeAdventureRewards,
  type AdventureReward,
} from "@/adventure/data/v2/adventureRewards";
import { parseV2Class } from "@/adventure/data/v2/classes";
import { parseProficiency } from "@/adventure/data/v2/proficiency";
import {
  SEASON_PASS_SAVE_KEY,
  claimSeasonPass,
  creditSeasonPassXp,
  parseSeasonPassSave,
  seasonPassLaunched,
  seasonPassNeedsStart,
  seasonPassView,
  startSeasonPass,
  type SeasonPassSave,
  type SeasonPassView,
} from "@/adventure/data/v2/seasonPass";
import {
  V2_JOB_CATALOG,
  jobIdFromLegacy,
} from "@/adventure/data/v2/v2JobCatalog";
import {
  parseRepeatSave,
  rolloverRepeatSave,
  type RepeatSave,
  type RepeatSignals,
} from "@/adventure/data/v2/v2RepeatQuests";
import { db } from "@/db";
import {
  creditAdventureCoins,
  getAdventureCoinBalance,
} from "./adventureCoinAccount";
import { grantAdventureRewardsInTx } from "./adventureRewardGrants";
import { lockSaveForUpdate, readSave, upsertSave } from "./savesKv";
import {
  REPEAT_QUESTS_KEY,
  assembleQuestExtras,
  buildRepeatSignals,
} from "./v2QuestContext";
import { readRepeatSignalSaves } from "./v2QuestSaves";

/** 신규 줄을 받지 않게 되는 직업 차수. */
const SEASON_PASS_VETERAN_JOB_TIER = 6;

/**
 * 신규 줄 대상인가: 6차 이상 직업을 한 번도 열지 않은 계정. 지금 직업, 전직 이력, 숙련도가
 * 쌓인 직업을 모두 본다(전직 이력이 생기기 전의 저장은 숙련도로 보완한다).
 */
export function seasonPassNewbie(
  charRaw: unknown,
  proficiencyRaw: unknown,
): boolean {
  const char = (charRaw ?? {}) as { class?: unknown; specChoice?: unknown };
  const proficiency = parseProficiency(proficiencyRaw);
  const jobIds = new Set<string>([
    jobIdFromLegacy(
      parseV2Class(char.class),
      typeof char.specChoice === "string" ? char.specChoice : null,
    ),
    ...(proficiency.jobHistory ?? []),
    ...Object.keys(proficiency.jobCumLevel ?? {}),
  ]);
  for (const jobId of jobIds) {
    const tier = V2_JOB_CATALOG[jobId as keyof typeof V2_JOB_CATALOG]?.tier;
    if (typeof tier === "number" && tier >= SEASON_PASS_VETERAN_JOB_TIER) {
      return false;
    }
  }
  return true;
}

export type SeasonPassQuestState = {
  repeat: RepeatSave;
  signals: RepeatSignals;
};

async function readQuestState(userId: string): Promise<SeasonPassQuestState> {
  const repeat = parseRepeatSave(
    await readSave<unknown>(db, userId, REPEAT_QUESTS_KEY, {}),
  );
  const { advLogRaw, ...signalSaves } = await readRepeatSignalSaves(db, userId);
  const extras = await assembleQuestExtras(db, userId);
  return { repeat, signals: buildRepeatSignals(advLogRaw, extras, signalSaves) };
}

/**
 * 시즌 패스를 지금 상태로 맞추고 맞춘 저장을 돌려준다. 그 시즌에 처음 읽는 것이면 시즌을
 * 시작하며 신규 줄 대상인지 정하고, 채운 일일·주간 퀘스트의 경험치를 넣는다.
 *
 * 퀘스트 저장은 고치지 않는다. 주기가 아직 넘어가지 않은 저장이면 넘긴 모양을 계산만 해서
 * 지난 주기 것까지 넣는다. 바뀐 것이 있을 때만 패스 저장 하나를 잠그고 쓴다(다른 잠금을
 * 쥐지 않으므로 어느 경로와도 잠금 순서가 엇갈리지 않는다).
 */
export async function syncSeasonPass(
  userId: string,
  now: number,
  quests?: SeasonPassQuestState,
): Promise<SeasonPassSave> {
  if (!seasonPassLaunched(now)) return { seasons: [] };

  const current = parseSeasonPassSave(
    await readSave<unknown>(db, userId, SEASON_PASS_SAVE_KEY, null),
  );
  const state = quests ?? (await readQuestState(userId));
  const repeat = rolloverRepeatSave(
    state.repeat,
    new Date(now),
    state.signals,
  ).save;
  const credit = (save: SeasonPassSave) =>
    creditSeasonPassXp({ save, repeat, signals: state.signals, now });

  if (!seasonPassNeedsStart(current, now) && !credit(current).changed) {
    return current;
  }

  return db.transaction(async (tx) => {
    let save = parseSeasonPassSave(
      await lockSaveForUpdate<unknown>(tx, userId, SEASON_PASS_SAVE_KEY, null),
    );
    const before = save;
    if (seasonPassNeedsStart(save, now)) {
      const charRaw = await readSave<unknown>(tx, userId, "character.v2", {});
      const proficiencyRaw = await readSave<unknown>(
        tx,
        userId,
        "proficiency.v2",
        {},
      );
      save = startSeasonPass(save, now, seasonPassNewbie(charRaw, proficiencyRaw));
    }
    save = credit(save).save;
    if (save !== before) {
      await upsertSave(tx, userId, SEASON_PASS_SAVE_KEY, save);
    }
    return save;
  });
}

export type SeasonPassClaimResult =
  | {
      ok: true;
      coins: number;
      granted: { coins: number; items: AdventureReward[] };
      view: SeasonPassView;
    }
  | { ok: false; error: "nothing_to_claim"; view: SeasonPassView };

/**
 * 받을 수 있는 단계 보상을 모두 받는다. 주화는 줄과 단계 범위마다 장부에 한 건씩 남기고,
 * 아이템은 합쳐서 한 번에 넣는다.
 *
 * 잠금 순서: character.v2 → 패스 저장 → 주화 계정 → 보상 저장들(회복약 저장이 마지막).
 */
export async function claimSeasonPassRewards(
  userId: string,
  now: number,
): Promise<SeasonPassClaimResult> {
  if (!seasonPassLaunched(now)) {
    return {
      ok: false,
      error: "nothing_to_claim",
      view: seasonPassView({ seasons: [] }, now),
    };
  }
  // 방금 채운 퀘스트의 경험치부터 넣는다(수령과는 다른 트랜잭션이라 잠금이 겹치지 않는다).
  await syncSeasonPass(userId, now);

  return db.transaction(async (tx): Promise<SeasonPassClaimResult> => {
    await lockSaveForUpdate<unknown>(tx, userId, "character.v2", {});
    const save = parseSeasonPassSave(
      await lockSaveForUpdate<unknown>(tx, userId, SEASON_PASS_SAVE_KEY, null),
    );
    const claimed = claimSeasonPass(save, now);
    if (claimed.grants.length === 0) {
      return {
        ok: false,
        error: "nothing_to_claim",
        view: seasonPassView(claimed.save, now),
      };
    }
    await upsertSave(tx, userId, SEASON_PASS_SAVE_KEY, claimed.save);

    let coins = 0;
    const items: AdventureReward[] = [];
    for (const grant of claimed.grants) {
      if (grant.coins > 0) {
        await creditAdventureCoins(tx, {
          userId,
          coins: grant.coins,
          eventKey: `pass:${grant.seasonId}:${grant.track}:${grant.from}-${grant.to}`,
          kind: "pass_level",
          sourceId: grant.seasonId,
          detail: { track: grant.track, from: grant.from, to: grant.to },
        });
        coins += grant.coins;
      }
      items.push(...grant.items);
    }
    const merged = mergeAdventureRewards(items);
    if (merged.length > 0) {
      await grantAdventureRewardsInTx(tx, userId, merged, now);
    }
    return {
      ok: true,
      coins: await getAdventureCoinBalance(tx, userId),
      granted: { coins, items: merged },
      view: seasonPassView(claimed.save, now),
    };
  });
}
