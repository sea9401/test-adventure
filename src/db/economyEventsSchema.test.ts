import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { economyEvents, storageDeletionQueue } from "./schema";

describe("경제 기록과 회원 탈퇴", () => {
  it("본인 기록은 users 외래 키로 묶지 않아 탈퇴 삭제가 수십만 행을 한 번에 고쳐 쓰지 않는다", () => {
    const config = getTableConfig(economyEvents);
    const referencingColumns = config.foreignKeys.map((foreignKey) =>
      foreignKey.reference().columns.map((column) => column.name),
    );

    expect(referencingColumns).toEqual([["counterparty_user_id"]]);
  });

  it("거래 상대 참조는 값이 있는 행만 담은 색인으로 찾아 전체 훑기를 하지 않는다", () => {
    const config = getTableConfig(economyEvents);
    const counterpartyIndex = config.indexes.find(
      (candidate) => candidate.config.name === "economy_events_counterparty_idx",
    );

    expect(counterpartyIndex).toBeDefined();
    expect(counterpartyIndex?.config.where).toBeDefined();
  });

  it("탈퇴 뒤 처리 대기열이 경제 기록 익명화 작업을 받는다", () => {
    const config = getTableConfig(storageDeletionQueue);
    const kindCheck = config.checks.find(
      (candidate) => candidate.name === "storage_deletion_queue_kind_check",
    );
    const text = (kindCheck?.value.queryChunks ?? [])
      .map((chunk) =>
        typeof chunk === "object" && chunk !== null && "value" in chunk
          ? (chunk.value as string[]).join("")
          : "",
      )
      .join("");

    expect(text).toContain("'economy_events_user'");
  });
});
