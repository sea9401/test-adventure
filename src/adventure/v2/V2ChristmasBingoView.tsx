"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  BINGO_BOARD_COINS,
  BINGO_BOARD_EMBLEM_BOXES,
  BINGO_CELL_COINS,
  BINGO_COIN_NAME,
  BINGO_LINE_COINS,
  BINGO_LINES,
  maxBingoShopQuantity,
  type BingoBoardId,
  type BingoBoardView,
  type BingoCellId,
  type ChristmasBingoView,
} from "@/adventure/data/v2/christmasBingo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { ShopQuantityControl, useShopQuantity } from "./ShopQuantityControl";
import { useChristmasBingo, type ChristmasBingoBusy } from "./useChristmasBingo";

const dayFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
});

/** 종료 시각(다음 날 0시) 직전의 날짜. 예: 12월 24일. */
function lastDayLabel(endsAt: number): string {
  return dayFormat.format(endsAt - 1);
}

const BANNER_IMAGE = "/images/event/bingo-banner.webp";
const CARD_IMAGE = "/images/event/bingo-card.webp";
const RING_IMAGE = "/images/event/bingo-ring.webp";
const STROKE_IMAGE = "/images/event/bingo-stroke.webp";
const COIN_IMAGE = "/images/event/bingo-coin.webp";

const TILE_IMAGES: Record<BingoCellId, string> = {
  free: "/images/event/bingo-tile-free.webp",
  hunt: "/images/event/bingo-tile-hunt.webp",
  big_hunt: "/images/event/bingo-tile-big_hunt.webp",
  fishing: "/images/event/bingo-tile-fishing.webp",
  fish_trap: "/images/event/bingo-tile-fish_trap.webp",
  enhance: "/images/event/bingo-tile-enhance.webp",
  farm: "/images/event/bingo-tile-farm.webp",
  woodcutting: "/images/event/bingo-tile-woodcutting.webp",
  log_pile: "/images/event/bingo-tile-log_pile.webp",
  mining: "/images/event/bingo-tile-mining.webp",
  ore_cart: "/images/event/bingo-tile-ore_cart.webp",
  crafting: "/images/event/bingo-tile-crafting.webp",
  cooking: "/images/event/bingo-tile-cooking.webp",
  feast: "/images/event/bingo-tile-feast.webp",
  arena: "/images/event/bingo-tile-arena.webp",
  trophy: "/images/event/bingo-tile-trophy.webp",
  coop: "/images/event/bingo-tile-coop.webp",
  tower: "/images/event/bingo-tile-tower.webp",
  market_list: "/images/event/bingo-tile-market_list.webp",
  market_bid: "/images/event/bingo-tile-market_bid.webp",
  coin_purse: "/images/event/bingo-tile-coin_purse.webp",
  market_win: "/images/event/bingo-tile-market_win.webp",
  life_request: "/images/event/bingo-tile-life_request.webp",
  daily_quest: "/images/event/bingo-tile-daily_quest.webp",
  advent: "/images/event/bingo-tile-advent.webp",
};

// 카드는 그림이라 밝은 화면과 어두운 화면에서 같은 색으로 보인다. 글자와 줄도 카드에 맞춘 색으로 고정한다.
const INK = "#3a2413";
const RULE = "rgba(110, 78, 40, 0.75)";
const ONE_LEFT_FILL = "rgba(245, 200, 75, 0.42)";

const count = (value: number) => value.toLocaleString("ko-KR");

/**
 * 칸 안에 들어가게 줄인 진행도. 목표가 1만 이상이면 "6.1/10만", 천 단위면 "120/2천", "1.1/1.2천"처럼 적는다.
 * 줄인 값은 내림이라 목표에 닿기 전에는 목표와 같아 보이지 않는다. 정확한 수는 고른 칸의 과제에 보인다.
 */
export function bingoProgressLabel(value: number, goal: number): string {
  if (goal >= 10_000) return `${Math.floor(value / 1000) / 10}/${goal / 10_000}만`;
  if (goal >= 1000) {
    const shown = value >= 1000 && goal % 1000 !== 0 ? `${Math.floor(value / 100) / 10}` : count(value);
    return `${shown}/${goal / 1000}천`;
  }
  return `${count(value)}/${count(goal)}`;
}

function BingoCard({
  board,
  selected,
  onSelect,
}: {
  board: BingoBoardView;
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  return (
    <div
      className="relative -mx-3 -mt-3"
      style={{
        backgroundImage: `url(${CARD_IMAGE})`,
        backgroundSize: "100% 100%",
        padding: "9.5% 9% 9.5%",
        color: INK,
      }}
    >
      <div className="relative">
        <ol aria-label={board.name} className="grid grid-cols-5 border-2" style={{ borderColor: RULE }}>
          {board.cells.map((cell) => {
            const status = cell.done
              ? "완료"
              : `${count(cell.progress)}/${count(cell.goal)}${cell.unit}`;
            return (
              <li key={cell.index} className="contents">
                <button
                  type="button"
                  aria-pressed={selected === cell.index}
                  aria-label={`${cell.label}, ${status}${cell.oneLeft ? ", 빙고까지 한 칸" : ""}`}
                  onClick={() => onSelect(cell.index)}
                  className={`relative flex h-[5.4rem] flex-col items-center border px-0.5 pt-1 text-center ${
                    selected === cell.index
                      ? "z-10 outline outline-[3px] -outline-offset-2 outline-sky-500"
                      : ""
                  }`}
                  style={{
                    borderColor: RULE,
                    background: cell.oneLeft ? ONE_LEFT_FILL : "transparent",
                  }}
                >
                  <Image
                    src={TILE_IMAGES[cell.taskId]}
                    alt=""
                    width={44}
                    height={44}
                    className="size-11 object-contain"
                  />
                  {cell.done ? (
                    <Image
                      src={RING_IMAGE}
                      alt=""
                      width={52}
                      height={52}
                      className="absolute left-1/2 top-0 size-[3.25rem] -translate-x-1/2 object-contain"
                      style={{ rotate: `${(cell.index * 67) % 360}deg`, opacity: 0.9 }}
                    />
                  ) : null}
                  <span className="mt-0.5 break-keep text-xs font-bold leading-tight">
                    {cell.label}
                  </span>
                  <span className="text-xs tabular-nums leading-tight">
                    {cell.done ? "완료" : bingoProgressLabel(cell.progress, cell.goal)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {/* 완성한 줄을 긋는 붓 선. 칸 그림의 한가운데를 지나게 5×5 좌표로 놓는다. */}
        <svg
          aria-hidden="true"
          viewBox="0 0 5 5"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full"
          style={{ opacity: board.completeLines.length > 3 ? 0.7 : 0.92 }}
        >
          {(board.complete ? [] : board.completeLines).map((line) => {
            const first = line[0]!;
            const last = line[4]!;
            const [x1, y1] = [(first % 5) + 0.5, Math.floor(first / 5) + 0.33];
            const [x2, y2] = [(last % 5) + 0.5, Math.floor(last / 5) + 0.33];
            const length = Math.hypot(x2 - x1, y2 - y1) + 0.8;
            const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
            const thick = y1 === y2 ? 0.07 : x1 === x2 ? 0.1 : 0.085;
            return (
              <image
                key={line.join("-")}
                href={STROKE_IMAGE}
                preserveAspectRatio="none"
                x={-length / 2}
                y={-thick / 2}
                width={length}
                height={thick}
                transform={`translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${angle})`}
              />
            );
          })}
        </svg>
        {board.complete ? (
          <span
            className="absolute left-1/2 top-1/2 whitespace-nowrap rounded-md border-2 px-4 py-1 text-xl font-extrabold"
            style={{
              translate: "-50% -50%",
              rotate: "-6deg",
              background: "#fbeccb",
              borderColor: "#a51d25",
              color: "#a51d25",
            }}
          >
            올 빙고!
          </span>
        ) : null}
      </div>
    </div>
  );
}

function BoardPanel({
  board,
  busy,
  onClaimLines,
  onClaimBoard,
}: {
  board: BingoBoardView;
  busy: ChristmasBingoBusy;
  onClaimLines: (board: BingoBoardId) => void;
  onClaimBoard: (board: BingoBoardId) => void;
}) {
  const router = useRouter();
  // 처음에는 빙고에 가장 가까운 칸, 없으면 아직 끝내지 않은 첫 칸을 골라 둔다.
  const [selected, setSelected] = useState<number | null>(
    () =>
      (board.cells.find((cell) => cell.oneLeft) ?? board.cells.find((cell) => !cell.done))
        ?.index ?? null,
  );
  const picked = selected === null ? null : board.cells[selected] ?? null;
  const anyBusy = busy !== null;
  const hasOneLeft = board.cells.some((cell) => cell.oneLeft);

  return (
    <Card padding="sm" className="space-y-3 overflow-hidden">
      <BingoCard board={board} selected={selected} onSelect={setSelected} />

      {hasOneLeft && !board.complete ? (
        <p className="text-center text-xs font-semibold text-amber-700 dark:text-amber-300">
          노랗게 칠한 칸 하나만 채우면 빙고입니다.
        </p>
      ) : null}

      {picked ? (
        <section
          aria-label="고른 칸의 과제"
          aria-live="polite"
          className={`${SURFACE_INSET} p-3 text-sm`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-bold">{picked.task}</div>
              <div className="mt-0.5 text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
                {picked.done
                  ? "완료했습니다"
                  : `${count(picked.progress)}/${count(picked.goal)}${picked.unit}`}
                {" · "}
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  {BINGO_COIN_NAME} {BINGO_CELL_COINS}개
                </span>
              </div>
            </div>
            {!picked.done && picked.go && board.active ? (
              <Button
                size="sm"
                variant="primary"
                className="shrink-0 whitespace-nowrap"
                onClick={() => router.push(picked.go!.href)}
              >
                {picked.go.label}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-700">
        <div className="min-w-0">
          <div className="font-semibold tabular-nums">
            빙고 {board.completeLines.length}/{BINGO_LINES.length}줄
          </div>
          <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300">
            한 줄에 {BINGO_COIN_NAME} {count(BINGO_LINE_COINS)}개, 판을 다 채우면{" "}
            {count(BINGO_BOARD_COINS)}개와 문장 상자 {BINGO_BOARD_EMBLEM_BOXES}개를 더 받습니다.
          </div>
        </div>
        {board.claimableLines > 0 ? (
          <Button
            size="md"
            variant="primary"
            className="shrink-0 whitespace-nowrap"
            disabled={anyBusy}
            loading={busy === `lines:${board.id}`}
            onClick={() => onClaimLines(board.id)}
          >
            줄 보상 받기
          </Button>
        ) : board.boardClaimable ? (
          <Button
            size="md"
            variant="primary"
            className="shrink-0 whitespace-nowrap"
            disabled={anyBusy}
            loading={busy === `board:${board.id}`}
            onClick={() => onClaimBoard(board.id)}
          >
            판 완성 보상 받기
          </Button>
        ) : (
          <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
            {board.boardClaimed ? "모두 받음" : "받을 보상 없음"}
          </span>
        )}
      </div>

      {board.active ? (
        <p className="text-xs text-zinc-600 dark:text-zinc-300">
          과제는 이 판에 처음 접속한 때부터 셉니다. 접속해 있으면 몇 분마다 반영됩니다.
        </p>
      ) : null}
    </Card>
  );
}

function periodText(view: ChristmasBingoView): string {
  const christmasEnds = lastDayLabel(view.newyearStartsAt);
  const tasksEnd = lastDayLabel(view.tasksEndAt);
  const shopEnds = lastDayLabel(view.shopEndsAt);
  if (view.phase === "christmas") {
    return `과제를 끝낸 칸에 동그라미가 그려지고, 다섯 칸이 이어지면 빙고입니다. 크리스마스 판은 ${christmasEnds}까지이고, 다음 날 새해 판이 열립니다.`;
  }
  if (view.phase === "newyear") {
    return `과제를 끝낸 칸에 동그라미가 그려지고, 다섯 칸이 이어지면 빙고입니다. 새해 판은 ${tasksEnd}까지, 받지 않은 보상과 교환소는 ${shopEnds}까지입니다.`;
  }
  return `과제는 ${tasksEnd}에 끝났습니다. 받지 않은 보상과 교환소는 ${shopEnds}까지 이용할 수 있습니다.`;
}

export function ChristmasBingoContent({
  view,
  busy,
  onClaimLines,
  onClaimBoard,
  onClaimMilestone,
  onBuy,
}: {
  view: ChristmasBingoView;
  busy: ChristmasBingoBusy;
  onClaimLines: (board: BingoBoardId) => void;
  onClaimBoard: (board: BingoBoardId) => void;
  onClaimMilestone: (lines: number) => void;
  onBuy: (itemId: string, quantity: number) => void | Promise<void>;
}) {
  // 과제를 세는 판을 먼저 보여 준다. 과제가 끝난 뒤에는 마지막 판을 보여 준다.
  const [boardId, setBoardId] = useState<BingoBoardId>(view.activeBoard ?? "newyear");
  const board = view.boards.find((item) => item.id === boardId) ?? view.boards[0]!;
  const newyearOpens = dayFormat.format(view.newyearStartsAt);
  const anyBusy = busy !== null;

  return (
    <>
      <Card padding="none" className="overflow-hidden">
        <div className="game-scene-background relative aspect-[7/2] w-full">
          <Image
            src={BANNER_IMAGE}
            alt=""
            fill
            priority
            sizes="(min-width: 720px) 672px, 100vw"
            className="object-cover"
          />
        </div>
        <div className="space-y-3 p-4">
          <div>
            <h2 className="text-base font-extrabold">크리스마스 빙고</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{periodText(view)}</p>
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center text-sm font-semibold tabular-nums">
            <div className={`${SURFACE_INSET} whitespace-nowrap rounded-lg px-1 py-2`}>
              <dt className="sr-only">{board.name}에서 끝낸 칸</dt>
              <dd>칸 {board.doneCount}/25</dd>
            </div>
            <div className={`${SURFACE_INSET} whitespace-nowrap rounded-lg px-1 py-2`}>
              <dt className="sr-only">{board.name}에서 완성한 빙고 줄</dt>
              <dd>
                빙고 {board.completeLines.length}/{BINGO_LINES.length}
              </dd>
            </div>
            <div
              className={`${SURFACE_INSET} whitespace-nowrap rounded-lg px-1 py-2 text-amber-700 dark:text-amber-300`}
            >
              <dt className="sr-only">보유 {BINGO_COIN_NAME}</dt>
              <dd className="flex items-center justify-center gap-1">
                <Image src={COIN_IMAGE} alt="" width={18} height={18} className="size-[1.125rem]" />
                {count(view.coins)}개
              </dd>
            </div>
          </dl>
        </div>
      </Card>

      <SegmentedControl
        ariaLabel="빙고판"
        value={boardId}
        onChange={setBoardId}
        options={view.boards.map((item) => ({
          key: item.id,
          label: item.open ? item.name : `${item.name} · ${newyearOpens}`,
        }))}
      />

      {board.open ? (
        <BoardPanel
          key={board.id}
          board={board}
          busy={busy}
          onClaimLines={onClaimLines}
          onClaimBoard={onClaimBoard}
        />
      ) : (
        <Card padding="md" className="text-center text-sm text-zinc-600 dark:text-zinc-300">
          {board.name}은 {newyearOpens}에 열립니다.
        </Card>
      )}

      <Card padding="md" className="space-y-2">
        <SectionHeading title="누적 빙고 보상" />
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          두 판에서 완성한 줄을 모두 더합니다. 지금 {view.totalLines}줄입니다.
        </p>
        <ul aria-label="누적 빙고 보상" className="divide-y divide-zinc-200 dark:divide-zinc-700">
          {view.milestones.map((milestone) => (
            <li
              key={milestone.lines}
              className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"
            >
              <span className="min-w-0">
                <span className="font-semibold tabular-nums">{milestone.lines}줄</span>
                <span className="ml-2 text-zinc-600 dark:text-zinc-300">{milestone.label}</span>
              </span>
              {milestone.claimed ? (
                <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">받음</span>
              ) : milestone.claimable ? (
                <Button
                  size="sm"
                  disabled={anyBusy}
                  loading={busy === `claim:${milestone.lines}`}
                  onClick={() => onClaimMilestone(milestone.lines)}
                >
                  받기
                </Button>
              ) : (
                <span className="shrink-0 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {milestone.lines - view.totalLines}줄 남음
                </span>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card padding="md" className="space-y-2">
        <SectionHeading title="크리스마스 교환소" />
        <ul aria-label="크리스마스 교환소" className="divide-y divide-zinc-200 dark:divide-zinc-700">
          {view.shop.map((item) => (
            <BingoShopRow
              key={item.id}
              item={item}
              coins={view.coins}
              anyBusy={anyBusy}
              buying={busy === `buy:${item.id}`}
              onBuy={onBuy}
            />
          ))}
        </ul>
      </Card>
    </>
  );
}

function BingoShopRow({
  item,
  coins,
  anyBusy,
  buying,
  onBuy,
}: {
  item: ChristmasBingoView["shop"][number];
  coins: number;
  anyBusy: boolean;
  buying: boolean;
  onBuy: (itemId: string, quantity: number) => void | Promise<void>;
}) {
  const maxQuantity = maxBingoShopQuantity(item, coins);
  const quantityControl = useShopQuantity(maxQuantity);
  const { quantity } = quantityControl;
  const soldOut = item.limit !== null && item.purchased >= item.limit;
  const exchange = async () => {
    await onBuy(item.id, quantity);
    quantityControl.reset();
  };
  return (
    <li className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-2 text-sm">
      <div className="min-w-0">
        <span className="block truncate font-medium">{item.name}</span>
        <span className="block text-xs tabular-nums text-amber-700 dark:text-amber-300">
          {BINGO_COIN_NAME} {count(item.cost * quantity)}개
        </span>
        <ShopQuantityControl
          name={item.name}
          max={maxQuantity}
          disabled={anyBusy}
          control={quantityControl}
          unit="회"
        />
      </div>
      <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
        {item.limit === null ? "제한 없음" : `${item.purchased}/${item.limit}`}
      </span>
      <Button
        size="sm"
        disabled={maxQuantity < 1 || anyBusy}
        loading={buying}
        onClick={() => void exchange()}
      >
        {soldOut ? "완료" : "교환"}
      </Button>
    </li>
  );
}

export function V2ChristmasBingoView() {
  const { view, busy, notice, load, claimLines, claimBoard, claimMilestone, buy } =
    useChristmasBingo();

  return (
    <div className="space-y-4">
      {notice && <StatusBanner tone={notice.tone}>{notice.text}</StatusBanner>}
      {view ? (
        <ChristmasBingoContent
          view={view}
          busy={busy}
          onClaimLines={(board) => void claimLines(board)}
          onClaimBoard={(board) => void claimBoard(board)}
          onClaimMilestone={(lines) => void claimMilestone(lines)}
          onBuy={buy}
        />
      ) : (
        <Card padding="md" className="space-y-3 text-sm">
          <p>{notice ? "이벤트 정보를 확인할 수 없습니다." : "크리스마스 빙고를 불러오는 중…"}</p>
          {notice && <Button onClick={() => void load()}>다시 시도</Button>}
        </Card>
      )}
    </div>
  );
}
