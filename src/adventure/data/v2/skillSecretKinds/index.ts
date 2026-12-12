// 종류표 전체. 순서는 저장·정렬에 쓰이므로 뒤에만 덧붙인다.
import { LEGACY_SKILL_SECRET_KINDS } from "./legacy";

export const ALL_SKILL_SECRET_KINDS = [...LEGACY_SKILL_SECRET_KINDS] as const;
