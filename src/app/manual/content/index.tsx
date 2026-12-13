import type { ReactNode } from "react";
import { OverviewContent } from "./overview";
import { ControlsContent } from "./controls";
import { CombatContent } from "./combat";
import { CombatFormulasContent } from "./combat-formulas";
import { HuntingContent } from "./hunting";
import { CoopContent } from "./coop";
import { StatsContent } from "./stats";
import { JobsContent } from "./jobs";
import { JobCodexContent } from "./job-codex";
import { SkillsContent } from "./skills";
import { SkillSecretsContent } from "./skill-secrets";
import { QuestsContent } from "./quests";
import { LevelingContent } from "./leveling";
import { EquipmentContent } from "./equipment";
import { EnhanceContent } from "./enhance";
import { EconomyContent } from "./economy";
import { TownContent } from "./town";
import { GuildContent } from "./guild";
import { PlazaContent } from "./plaza";
import { CompendiumContent } from "./compendium";
import { ArenaContent } from "./arena";
import { PastimesContent } from "./pastimes";

// 슬러그 → 그 섹션의 본문 컴포넌트.
export const MANUAL_CONTENT: Record<string, () => ReactNode> = {
  overview: OverviewContent,
  controls: ControlsContent,
  combat: CombatContent,
  "combat-formulas": CombatFormulasContent,
  hunting: HuntingContent,
  coop: CoopContent,
  stats: StatsContent,
  jobs: JobsContent,
  "job-codex": JobCodexContent,
  skills: SkillsContent,
  "skill-secrets": SkillSecretsContent,
  quests: QuestsContent,
  leveling: LevelingContent,
  equipment: EquipmentContent,
  enhance: EnhanceContent,
  economy: EconomyContent,
  town: TownContent,
  guild: GuildContent,
  plaza: PlazaContent,
  compendium: CompendiumContent,
  arena: ArenaContent,
  pastimes: PastimesContent,
};
