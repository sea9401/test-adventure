import { FINAL_BOSS_FRUIT_PITY } from "@/adventure/data/v2/unexploredFinalBoss";
import type { CoopClaimReward } from "@/adventure/v2/coop/useCoopBossState";

type PersonalReward = Extract<CoopClaimReward, { rewardMode: "unexplored_personal" }>;

// 개인 토벌 수령 결과의 줄들. 협동 보스 목록과 상세 화면이 같이 쓴다(<ul> 안에 넣는다).
export function CoopPersonalRewardLines({ reward }: { reward: PersonalReward }) {
  if ("final" in reward) {
    return (
      <>
        {reward.riskTier ? <li>위험도 {reward.riskTier} 처치</li> : null}
        {reward.spFruit > 0 ? (
          <li>
            <span className="font-semibold">{reward.spFruitName}</span> ×{reward.spFruit} (소모품 탭에서 사용 시 SP 최대치 ↑)
          </li>
        ) : (
          <li>
            {reward.spFruitName}: 얻지 못함 (연속 {reward.fruitPity}/{FINAL_BOSS_FRUIT_PITY})
          </li>
        )}
        {reward.ladderFragments ? (
          <li>
            위험도 {reward.ladderTiers?.at(-1) ?? reward.riskTier} 첫 처치: 룬 조각 ×{reward.ladderFragments.toLocaleString()}
          </li>
        ) : null}
        {reward.ladderTitleNames?.map((name) => (
          <li key={name}>
            칭호 <span className="font-semibold">{name}</span>
          </li>
        ))}
      </>
    );
  }
  return (
    <>
      {reward.riskTier ? <li>위험도 {reward.riskTier} 처치</li> : null}
      <li>우두머리 핵 ×{reward.bossCore}</li>
      <li>연결 특화 재료 ×{reward.poolMaterialCount}</li>
      {reward.coopCoin ? <li>협동 주화 ×{reward.coopCoin}</li> : null}
      {reward.uniqueNames.map((name, index) => (
        <li key={`${reward.uniqueIds[index]}-${index}`}>
          고유 장비 <span className="font-semibold">{name}</span>
        </li>
      ))}
    </>
  );
}
