// 요청 모양 관찰 — 기록 전용.
//
// 여기서 나온 신호는 운영 기록에만 남고 판정·보상·응답에는 쓰이지 않는다.
// 어떤 요청을 볼지와 기준값은 코드가 아니라 운영 설정에서 읽는다. 설정이 없으면
// 아무 신호도 내지 않는다.

export type RequestShapeHeaderRule = {
  /** 호출부가 넘기는 요청 이름. */
  route: string;
  /** 값을 볼 머리말 이름(소문자). */
  header: string;
  /** 머리말 값의 경로가 이 중 하나로 시작하면 정상으로 본다. */
  allowPathPrefixes: string[];
  /** 머리말이 아예 없는 요청도 셀지. */
  countMissing: boolean;
  /** 하루 동안 이만큼 쌓이면 한 번 기록한다. */
  minPerDay: number;
};

export type RequestShapeRules = {
  headerRules: RequestShapeHeaderRule[];
  /** 받을 것이 없는 수령 요청이 하루 동안 이만큼 쌓이면 한 번 기록한다. */
  rejectedClaims: { minPerDay: number } | null;
};

export const EMPTY_REQUEST_SHAPE_RULES: RequestShapeRules = {
  headerRules: [],
  rejectedClaims: null,
};

const DAY_MS = 24 * 60 * 60_000;
const MAX_HEADER_RULES = 8;
const MAX_PREFIXES = 16;
const MAX_PREFIX_LENGTH = 120;
const MAX_PER_DAY = 100_000;
const MAX_SAMPLES = 5;
const MAX_SAMPLE_LENGTH = 80;
const DEFAULT_MAX_KEYS = 20_000;

function perDay(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const n = Math.floor(value);
  return n >= 1 ? Math.min(MAX_PER_DAY, n) : null;
}

function parseHeaderRule(raw: unknown): RequestShapeHeaderRule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const route = typeof r.route === "string" ? r.route.trim() : "";
  const header = typeof r.header === "string" ? r.header.trim().toLowerCase() : "";
  if (!/^[a-z0-9-]{1,48}$/.test(route)) return null;
  if (!/^[a-z0-9-]{1,64}$/.test(header)) return null;
  const rawPrefixes = Array.isArray(r.allowPathPrefixes) ? r.allowPathPrefixes : [];
  const allowPathPrefixes = rawPrefixes
    .filter((prefix): prefix is string => typeof prefix === "string")
    .map((prefix) => prefix.trim())
    .slice(0, MAX_PREFIXES);
  if (
    allowPathPrefixes.length === 0 ||
    allowPathPrefixes.some(
      (prefix) => !prefix.startsWith("/") || prefix.length > MAX_PREFIX_LENGTH,
    )
  ) {
    return null;
  }
  const minPerDay = perDay(r.minPerDay);
  if (minPerDay === null) return null;
  return {
    route,
    header,
    allowPathPrefixes,
    countMissing: r.countMissing === true,
    minPerDay,
  };
}

export function parseRequestShapeRules(raw: unknown): RequestShapeRules {
  if (!raw || typeof raw !== "object") return EMPTY_REQUEST_SHAPE_RULES;
  const r = raw as Record<string, unknown>;
  const headerRules = (Array.isArray(r.headerRules) ? r.headerRules : [])
    .map(parseHeaderRule)
    .filter((rule): rule is RequestShapeHeaderRule => rule !== null)
    .slice(0, MAX_HEADER_RULES);
  const rejectedRaw = r.rejectedClaims;
  const rejectedMin =
    rejectedRaw && typeof rejectedRaw === "object"
      ? perDay((rejectedRaw as Record<string, unknown>).minPerDay)
      : null;
  return {
    headerRules,
    rejectedClaims: rejectedMin === null ? null : { minPerDay: rejectedMin },
  };
}

function pathOf(value: string): string {
  try {
    return new URL(value).pathname;
  } catch {
    return value.split(/[?#]/)[0] ?? "";
  }
}

// 표본에는 경로의 앞 두 마디만 남긴다. 뒤쪽 마디에는 개별 기록의 식별자가 들어간다.
function sampleOf(path: string): string {
  const head = path.split("/").filter(Boolean).slice(0, 2).join("/");
  return `/${head}`.slice(0, MAX_SAMPLE_LENGTH);
}

export function observeHeaderRule(
  rule: RequestShapeHeaderRule,
  headers: { get(name: string): string | null },
): { mismatch: boolean; sample: string } {
  const value = headers.get(rule.header)?.trim();
  if (!value) return { mismatch: rule.countMissing, sample: "" };
  const path = pathOf(value);
  return {
    mismatch: !rule.allowPathPrefixes.some((prefix) => path.startsWith(prefix)),
    sample: sampleOf(path),
  };
}

type ShapeBucket = {
  count: number;
  resetAt: number;
  reported: boolean;
  samples: string[];
};

export type ShapeCounterReport = { count: number; samples: string[] };

/**
 * 계정·신호별 하루 횟수. 기준에 닿는 순간에만 결과를 돌려주고, 그 하루가 끝날 때까지는
 * 다시 돌려주지 않는다. 프로세스 메모리에만 두므로 재시작하면 처음부터 다시 센다.
 */
export function createShapeCounter(options: { maxKeys?: number } = {}) {
  const maxKeys = options.maxKeys ?? DEFAULT_MAX_KEYS;
  const buckets = new Map<string, ShapeBucket>();

  function makeRoom(now: number) {
    if (buckets.size < maxKeys) return;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
    while (buckets.size >= maxKeys) {
      const oldest = buckets.keys().next();
      if (oldest.done) return;
      buckets.delete(oldest.value);
    }
  }

  return {
    hit(
      key: string,
      minCount: number,
      now: number,
      sample?: string,
    ): ShapeCounterReport | null {
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        buckets.delete(key);
        makeRoom(now);
        bucket = { count: 0, resetAt: now + DAY_MS, reported: false, samples: [] };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      if (
        sample &&
        bucket.samples.length < MAX_SAMPLES &&
        !bucket.samples.includes(sample)
      ) {
        bucket.samples.push(sample);
      }
      if (bucket.reported || bucket.count < minCount) return null;
      bucket.reported = true;
      return { count: bucket.count, samples: [...bucket.samples] };
    },
    size(): number {
      return buckets.size;
    },
    clear(): void {
      buckets.clear();
    },
  };
}
