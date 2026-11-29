import type { Dispatch, SetStateAction } from "react";

type DraftSetter = Dispatch<SetStateAction<Record<string, string>>>;

function withoutKey(record: Record<string, string>, key: string): Record<string, string> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

/**
 * 묶음(재료·소모품) 일부를 등록한 뒤에 할 일을 만든다.
 *
 * 같은 재료를 같은 수량·가격으로 여러 번 나눠 올리는 일이 많아(2026-11 운영 자료: 10분 안에 이어 올린
 * 등록의 94%가 직전과 같은 수량·가격) 칸에 적은 값은 남겨 둔다. 남은 수량이 방금 올린 수량에 못 미치면
 * 그 값으로는 다시 올릴 수 없으므로 그 물건의 가격·수량 칸만 비운다.
 */
export function afterStackListing(
  key: string,
  have: number,
  listedQty: number,
  setters: readonly DraftSetter[],
  reload: () => Promise<unknown>,
): () => Promise<unknown> {
  return () => {
    if (have - listedQty < listedQty) {
      for (const set of setters) set((current) => withoutKey(current, key));
    }
    return reload();
  };
}
