"use client";

import type { SecretBranchNodeKind } from "@/adventure/data/v2/skillSecretBranch";
import {
  SECRET_BRANCH_STATE_LABEL,
  secretBranchMatchesSearch,
  type SecretBranchModel,
  type SecretBranchNodeModel,
} from "./secretBranchModel";

const GLYPH: Record<SecretBranchNodeKind, string> = { search: "◈", target: "◎", refine: "✦", salvage: "↺" };

// 탐사망 노드(찍음 = 호박색)와 구분되도록 청록을 쓴다. 고른 칸은 탐사망과 같은 보라다.
function colors(node: SecretBranchNodeModel, selected: boolean) {
  if (selected) return { fill: "#7c3aed", stroke: "#c4b5fd", text: "#ffffff" };
  if (node.state === "active") return { fill: "#0f766e", stroke: "#5eead4", text: "#ffffff" };
  if (node.state === "available") return { fill: "#f0fdfa", stroke: "#14b8a6", text: "#115e59" };
  return { fill: "#e4e4e7", stroke: "#a1a1aa", text: "#71717a" };
}

/** 탐사망 지도 위의 비결 가지 48칸. UnexploredTreeViewport의 svg 안에 그린다. */
export function SecretBranchLayer({
  model,
  selectedId,
  onSelect,
  search,
}: {
  model: SecretBranchModel;
  selectedId: string | null;
  onSelect: (nodeId: string) => void;
  /** 탐사 노드 찾기 입력. 찾는 중에는 맞지 않는 칸을 흐리게 한다. */
  search: string;
}) {
  const searching = search.trim().length > 0;
  return (
    <g data-secret-branch-layer>
      {model.edges.map((edge) => (
        <line
          key={edge.to}
          x1={edge.x1}
          y1={edge.y1}
          x2={edge.x2}
          y2={edge.y2}
          stroke={edge.active ? "#14b8a6" : "#d4d4d8"}
          strokeWidth={edge.active ? 5 : 3}
          strokeLinecap="round"
        />
      ))}
      {model.nodes.map((node) => {
        const selected = node.id === selectedId;
        const tone = colors(node, selected);
        const match = searching && secretBranchMatchesSearch(node, search);
        return (
          <g
            key={node.id}
            data-secret-branch-node={node.id}
            data-secret-branch-state={node.state}
            opacity={searching && !match ? 0.3 : undefined}
            role="button"
            tabIndex={0}
            aria-label={`비결 가지 선택: ${node.name} · ${SECRET_BRANCH_STATE_LABEL[node.state]}`}
            onClick={() => onSelect(node.id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") onSelect(node.id);
            }}
            className="cursor-pointer outline-none"
          >
            {match && <circle cx={node.x} cy={node.y} r={node.radius + 9} fill="none" stroke="#06b6d4" strokeWidth={6} />}
            <circle cx={node.x} cy={node.y} r={node.radius} fill={tone.fill} stroke={tone.stroke} strokeWidth={selected ? 7 : 4} />
            <text x={node.x} y={node.y + 6} textAnchor="middle" fontSize={node.kind === "search" ? 22 : 17} fontWeight="700" fill={tone.text}>
              {GLYPH[node.kind]}
            </text>
          </g>
        );
      })}
    </g>
  );
}
