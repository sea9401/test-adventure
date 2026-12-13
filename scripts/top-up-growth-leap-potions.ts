#!/usr/bin/env node

// 2026-12-13 성장 도약 패키지 회복약 인상(합계 40개 → 80개)의 소급 지급. 인상 배포 뒤에 한 번 실행한다.
//   npm run growth-leap:top-up-potions -- --dry-run
//   npm run growth-leap:top-up-potions -- --apply
// 여러 번 실행해도 한 계정은 한 번만 받는다.

import { executeGrowthLeapPotionTopUpCli } from "../src/lib/server/growthLeapPotionTopUp";

executeGrowthLeapPotionTopUpCli(process.argv.slice(2), {
  async loadRuntime() {
    const [{ db }, runner] = await Promise.all([
      import("../src/db"),
      import("../src/lib/server/growthLeapPotionTopUpRunner"),
    ]);
    return runner.createGrowthLeapPotionTopUpRuntime(db);
  },
  log: (message) => console.log(message),
  error: (message) => console.error(message),
}).then(
  (exitCode) => { process.exitCode = exitCode; },
  (error: unknown) => { console.error(error); process.exitCode = 1; },
);
