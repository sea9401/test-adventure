import Image from "next/image";
import { LockKey, Trophy } from "@phosphor-icons/react";
import type { TrophySymbol } from "@/adventure/data/v2/trophySymbols";

/**
 * 트로피 메달 가운데에 놓는 그림. 상징이 없는 트로피는 기본 컵 아이콘을 쓴다.
 * 은신 모드와 터미널 모드에서는 globals.css가 그림을 숨기고 컵(미획득은 자물쇠) 아이콘을 보여 준다.
 * 그림의 외곽선이 짙은 남색이라 메달 바탕은 어두운 화면에서도 밝은 색이어야 한다.
 */
export function TrophyArt({
  symbol,
  artSize,
  iconSize,
  locked = false,
}: {
  symbol: TrophySymbol | null | undefined;
  /** 그림 한 변(px). "fit"이면 메달 안쪽 크기에 맞춘다. */
  artSize: number | "fit";
  /** 그림 대신 보여 줄 아이콘 크기(px). */
  iconSize: number;
  locked?: boolean;
}) {
  const Fallback = locked ? LockKey : Trophy;
  if (!symbol) return <Fallback size={iconSize} weight="duotone" aria-hidden="true" />;
  return (
    <>
      <Image
        src={`/images/trophy/${symbol}.webp`}
        alt=""
        width={artSize === "fit" ? 44 : artSize}
        height={artSize === "fit" ? 44 : artSize}
        style={artSize === "fit" ? undefined : { width: artSize, height: artSize }}
        className={`ui-trophy-art object-contain ${artSize === "fit" ? "size-[80%]" : ""} ${locked ? "opacity-45 grayscale" : ""}`}
      />
      <Fallback size={iconSize} weight="duotone" aria-hidden="true" className="ui-trophy-fallback hidden" />
    </>
  );
}
