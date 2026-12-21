"use client";

import { useState } from "react";
import {
  V2_SKILLS,
  isLifestyleSkill,
} from "@/adventure/data/v2/v2Skills";
import { V2_EQUIPMENT } from "@/adventure/data/v2/v2Equipment";
import { BuildShareAttach } from "@/adventure/bulletin/BuildSharePicker";
import type { BuildShareDraft } from "@/adventure/bulletin/buildShareCompose";
import { PostDetailPage } from "@/adventure/bulletin/PostDetailPage";
import { PostListRow } from "@/adventure/bulletin/PostListRow";
import type { BulletinPost } from "@/adventure/bulletin/types";
import {
  bulletinBuildView,
  captureBulletinBuildShare,
} from "@/lib/bulletinBuildShare";

// 게시판 세팅 공유 미리보기 — 실제 복사 함수로 만든 세팅을 목록 줄, 글 상세, 글쓰기 첨부 줄에 그린다.
const skills = Object.values(V2_SKILLS).filter(
  (skill) => !isLifestyleSkill(skill),
);
const actives = skills.filter((skill) => !skill.passive).slice(40, 48);
const passives = skills.filter((skill) => skill.passive).slice(0, 3);
const equipped = [...actives, ...passives].map((skill) => skill.id);
const slots = ["weapon", "armor", "gloves", "boots", "ring"] as const;
const items = slots.map(
  (slot) =>
    Object.values(V2_EQUIPMENT)
      .filter((item) => item.slot === slot)
      .at(-1)!,
);

const captured = captureBulletinBuildShare({
  source: { source: "current" },
  skillsRaw: {
    learned: equipped,
    equipped,
    pattern: {
      blocks: [
        ...actives.flatMap((skill, index) => [
          {
            condition:
              index % 2 === 0
                ? { kind: "self_hp", op: "below", pct: 40 + index * 5 }
                : {
                    kind: "all",
                    conditions: [
                      { kind: "enemy_hp", op: "above", pct: 30 },
                      { kind: "turn", op: "every", value: index + 2 },
                    ],
                  },
            action: { kind: "skill", skillId: skill.id },
          },
          {
            condition: { kind: "self_mp", op: "above", pct: 20 + index },
            action: { kind: "skill", skillId: skill.id },
          },
        ]),
      ],
    },
  },
  equipmentRaw: {
    owned: items.map((item, index) => ({
      iid: `preview-${index}`,
      id: item.id,
      ...(index % 2 === 0 ? { enhance: { level: 7 + index, bonusPct: 0 } } : {}),
    })),
    equipped: Object.fromEntries(
      slots.map((slot, index) => [slot, `preview-${index}`]),
    ),
  },
  presetsRaw: [],
  jobName: "심연의 문장술사",
  level: 100,
});
const build = captured.ok ? bulletinBuildView(captured.build) : null;

const post: BulletinPost = {
  id: 1,
  authorUserId: "preview",
  name: "춘추전국시대",
  avatar: null,
  profileBorder: null,
  className: "심연의 문장술사",
  category: "guide",
  title: "미개척지 120 문장술사 세팅 공유합니다",
  content:
    "## 운용\n\n초반에는 각인을 먼저 쌓고, 체력이 절반 아래로 내려가면 회복을 우선합니다.\n\n- 장갑은 속도 옵션 우선\n- 반지는 치명 피해",
  createdAt: Date.UTC(2026, 11, 6, 3),
  updatedAt: null,
  scope: "public",
  guildName: null,
  mine: true,
  likeCount: 12,
  commentCount: 3,
  viewCount: 180,
  likedByMe: false,
  viewedByMe: true,
  authorActivity: null,
  build,
};

const noop = () => {};
// 미리보기에서는 서버에 보내지 않고 저장 결과만 흉내 낸다.
const previewSave = async () => ({
  name: "춘추전국시대 심연의 문장술사",
  skillPreset: { skillCount: equipped.length, notLearned: 3 },
  patternPreset: { blockCount: 16, notLearned: 2 },
  skillPresetsFull: false,
  patternPresetsFull: false,
});

export default function BulletinBuildSharePreviewPage() {
  const [createDraft, setCreateDraft] = useState<BuildShareDraft>({
    kind: "none",
  });
  const [editDraft, setEditDraft] = useState<BuildShareDraft>({ kind: "keep" });

  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl space-y-6 p-4">
      <section className="space-y-2">
        <h2 className="text-sm font-bold">목록</h2>
        <ul className="space-y-2">
          <PostListRow post={post} onOpen={noop} />
          <PostListRow
            post={{ ...post, id: 2, title: "세팅 없는 글", build: null }}
            onOpen={noop}
          />
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-bold">글쓰기: 새 글</h2>
        <BuildShareAttach
          draft={createDraft}
          onChange={setCreateDraft}
          attached={null}
          disabled={false}
        />
        <h2 className="text-sm font-bold">글쓰기: 세팅이 붙은 글 수정</h2>
        <BuildShareAttach
          draft={editDraft}
          onChange={setEditDraft}
          attached={build}
          disabled={false}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-bold">글 상세</h2>
        <PostDetailPage
          post={post}
          onBack={noop}
          onEdit={noop}
          onDelete={noop}
          onLikeUpdate={noop}
          onCommentCountChange={noop}
          onRequestSendMessage={noop}
          onSaveBuild={previewSave}
        />
      </section>
    </main>
  );
}
