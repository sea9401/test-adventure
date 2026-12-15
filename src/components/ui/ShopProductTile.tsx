import Image from "next/image";
import type { ReactNode } from "react";
import { ROW_THUMB_CLASS } from "./PersonThumb";
import { SURFACE_INSET } from "./surfaces";

// 상점 상품 칸 — 카드 안 격자에 놓는 한 칸. 그림, 이름, 보조 한 줄, 값 순서로 쌓는다.
//   설명 문단은 넣지 않는다. 자세한 내용은 누른 뒤 여는 창에서 보여 준다.
export function ShopProductTile({
  art,
  name,
  caption,
  price,
  muted = false,
  disabled = false,
  onClick,
}: {
  art: ReactNode;
  name: string;
  /** 재고·구매 한도·보유 상태 한 줄. 없으면 자리만 남긴다. */
  caption?: ReactNode;
  price: ReactNode;
  /** 품절·보유처럼 더 살 수 없는 상태. 그림과 글자를 흐리게 한다. */
  muted?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`${SURFACE_INSET} flex min-w-0 flex-col items-center px-3 pb-4 pt-5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus enabled:hover:border-amber-400 dark:enabled:hover:border-amber-600`}
    >
      <span aria-hidden className={muted ? "grayscale" : undefined}>
        {art}
      </span>
      <h3
        className={`mt-3 line-clamp-2 min-h-10 w-full text-sm font-semibold leading-5 ${
          muted ? "text-zinc-400 dark:text-zinc-500" : "text-zinc-900 dark:text-zinc-100"
        }`}
      >
        {name}
      </h3>
      <span className="mt-1 block min-h-4 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
        {caption}
      </span>
      <span
        className={`mt-2 block text-sm font-bold tabular-nums ${
          muted ? "text-zinc-400 dark:text-zinc-500" : "text-amber-700 dark:text-amber-300"
        }`}
      >
        {price}
      </span>
    </button>
  );
}

/** 상품 칸에 올리는 정사각 그림. 은신 모드와 터미널 모드에서는 숨긴다. */
export function ShopProductArt({ src, size = 72 }: { src: string; size?: number }) {
  return (
    <span
      className={`${ROW_THUMB_CLASS} relative block shrink-0 overflow-hidden rounded-2xl`}
      style={{ width: size, height: size }}
    >
      <Image src={src} alt="" fill sizes={`${size}px`} unoptimized className="object-contain" />
    </span>
  );
}

/** 상품 칸 격자. 휴대폰 두 줄, 넓은 화면 서너 줄. */
export const SHOP_PRODUCT_GRID_CLASS = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4";
