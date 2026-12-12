// 비결 정의 틀: 대상 스킬 정의의 사본을 고친다. 원래 정의는 건드리지 않는다.
//   걸리는 비결이 없으면 받은 객체를 그대로 돌려준다(비결이 없으면 전투 결과가 지금과 같다).
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SecretEffectOp, SecretPassiveOp } from "@/adventure/data/v2/skillSecretFrames";
import { skillSecretKind } from "@/adventure/data/v2/skillSecrets";
import { V2_STAT_KEYS, type V2StatKey } from "@/adventure/data/v2/v2StatKeys";
import type {
  V2PassiveSkillEffect,
  V2SkillDefinition,
  V2SkillEffect,
  V2SkillId,
} from "@/adventure/data/v2/v2Skills";

type Bag = Record<string, unknown>;

function readPath(root: Bag, key: string): unknown {
  let cursor: unknown = root;
  for (const part of key.split(".")) {
    if (typeof cursor !== "object" || cursor === null) return undefined;
    cursor = (cursor as Bag)[part];
  }
  return cursor;
}

/** 경로의 값을 바꾼 사본을 돌려준다. undefined를 쓰면 그 키를 지우고, 비게 된 묶음도 지운다. */
function writePath(root: Bag, key: string, value: unknown): Bag {
  const [head, ...rest] = key.split(".");
  const next: Bag = { ...root };
  if (rest.length === 0) {
    if (value === undefined) delete next[head];
    else next[head] = value;
    return next;
  }
  const child = typeof next[head] === "object" && next[head] !== null ? (next[head] as Bag) : {};
  const written = writePath(child, rest.join("."), value);
  if (Object.keys(written).length === 0) delete next[head];
  else next[head] = written;
  return next;
}

const numberAt = (root: Bag, key: string): number | undefined => {
  const value = readPath(root, key);
  return typeof value === "number" ? value : undefined;
};

/** 패시브 연산이 정의 밖에서 받아야 하는 것. */
export type SecretPassiveContext = {
  /** 능력치별 성장분(focusStat). 전투 능력치를 구할 때만 준다. */
  grown?: Partial<Record<V2StatKey, number>>;
};

/** 후보 가운데 가장 많이 기른 능력치. 같으면 능력치 순서가 앞선 쪽이다. 민첩은 고르지 않는다. */
function topGrownStat(grown: Partial<Record<V2StatKey, number>>, among: readonly string[]): V2StatKey | undefined {
  let top: V2StatKey | undefined;
  for (const key of V2_STAT_KEYS) {
    if (key === "dex" || !among.includes(key)) continue;
    if (top === undefined || (grown[key] ?? 0) > (grown[top] ?? 0)) top = key;
  }
  return top;
}

function focusStat(passive: Bag, mode: "boost" | "only", n: number, grown: SecretPassiveContext["grown"]): Bag {
  const stats = passive.statPct;
  if (!grown || typeof stats !== "object" || stats === null) return passive;
  const entries = Object.entries(stats as Record<string, number>);
  const topStat = topGrownStat(grown, entries.map(([key]) => key));
  if (!topStat) return passive;
  const focused =
    mode === "only"
      ? { [topStat]: n }
      : Object.fromEntries(entries.map(([key, value]) => [key, key === topStat ? value + n : value / 2]));
  return { ...passive, statPct: focused };
}

/** 패시브 사본에 연산을 차례로 적용한다. n은 비결의 수치다. */
export function applySecretPassiveOps(
  passive: V2PassiveSkillEffect,
  ops: readonly SecretPassiveOp[],
  n: number,
  ctx: SecretPassiveContext = {},
): V2PassiveSkillEffect {
  let next = passive as Bag;
  for (const op of ops) {
    if (op.op === "focusStat") {
      next = focusStat(next, op.mode, n, ctx.grown);
      continue;
    }
    const current = numberAt(next, op.key);
    switch (op.op) {
      case "drop":
        if (readPath(next, op.key) !== undefined) next = writePath(next, op.key, undefined);
        break;
      case "scale":
        if (current !== undefined) next = writePath(next, op.key, (current * op.pct) / 100);
        break;
      case "scaleToN":
        if (current !== undefined) next = writePath(next, op.key, (current * n) / 100);
        break;
      case "set":
        next = writePath(next, op.key, n);
        break;
      case "add":
        next = writePath(next, op.key, (current ?? 0) + n * (op.factor ?? 1));
        break;
      case "const":
        next = writePath(next, op.key, op.value);
        break;
      case "move":
        if (current !== undefined) {
          next = writePath(writePath(next, op.key, undefined), op.to, (numberAt(next, op.to) ?? 0) + current);
        }
        break;
    }
  }
  return next as V2PassiveSkillEffect;
}

/** 이 스킬에 걸린 틀 종류의 패시브 연산을 적용한다. aggregateEquippedPassives의 셋째 인자로 쓴다. */
export function rewriteSecretPassive(
  skillId: V2SkillId,
  passive: V2PassiveSkillEffect,
  secrets: readonly SkillSecretCombatEffect[] | undefined,
  ctx: SecretPassiveContext = {},
): V2PassiveSkillEffect {
  if (!secrets || secrets.length === 0) return passive;
  let next = passive;
  for (const effect of secrets) {
    if (effect.skillId !== skillId) continue;
    const ops = skillSecretKind(effect.kindId)?.frame.passive;
    if (ops && ops.length > 0) next = applySecretPassiveOps(next, ops, effect.value, ctx);
  }
  return next;
}

const withField = (effect: V2SkillEffect, field: string, value: number): V2SkillEffect =>
  ({ ...effect, [field]: value }) as V2SkillEffect;

/** 효과 목록의 사본에 연산을 차례로 적용한다. n은 비결의 수치다. */
export function applySecretEffectOps(
  effects: readonly V2SkillEffect[],
  ops: readonly SecretEffectOp[],
  n: number,
): V2SkillEffect[] {
  let next = [...effects];
  for (const op of ops) {
    switch (op.op) {
      case "remove":
        next = next.filter((effect) => effect.kind !== op.kind);
        break;
      case "set":
        next = next.map((effect) => (effect.kind === op.kind ? withField(effect, op.field, n) : effect));
        break;
      case "scale":
        next = next.map((effect) => {
          const current = (effect as Bag)[op.field];
          return effect.kind === op.kind && typeof current === "number"
            ? withField(effect, op.field, (current * ((op.pct ?? n) + (op.plus ?? 0))) / 100)
            : effect;
        });
        break;
      case "damagePct":
        next = next.map((effect) => (effect.kind === "damage" ? { ...effect, damagePct: n } : effect));
        break;
      case "add":
        next = [...next, op.field ? withField(op.effect, op.field, n) : op.effect];
        break;
      case "const":
        next = next.map((effect) => (effect.kind === op.kind ? withField(effect, op.field, op.value) : effect));
        break;
    }
  }
  return next;
}

/** 이 스킬에 걸린 틀 종류의 효과 연산을 적용한다. 전용 변환(skillSecretDefinition) 뒤에 부른다. */
export function rewriteSecretSkillDefinition(
  def: V2SkillDefinition,
  secrets: readonly SkillSecretCombatEffect[] | undefined,
): V2SkillDefinition {
  if (!secrets || secrets.length === 0) return def;
  let next = def;
  for (const effect of secrets) {
    if (effect.skillId !== def.id) continue;
    const ops = skillSecretKind(effect.kindId)?.frame.effects;
    if (ops && ops.length > 0) next = { ...next, effects: applySecretEffectOps(next.effects, ops, effect.value) };
  }
  return next;
}
