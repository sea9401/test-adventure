CREATE TABLE "character_milestones" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"ref" text DEFAULT '' NOT NULL,
	"occurred_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "character_milestones_kind_check" CHECK ("character_milestones"."kind" in ('character_created', 'tier7_job', 'mastery_tower_100'))
);
--> statement-breakpoint
ALTER TABLE "character_milestones" ADD CONSTRAINT "character_milestones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "character_milestones_user_kind_ref_uq" ON "character_milestones" USING btree ("user_id","kind","ref");--> statement-breakpoint
-- 최근 30일 안에 만든 캐릭터는 전체 소식(30일 보관)에 남은 새 모험가 합류 시각으로 채운다.
-- 그보다 오래된 캐릭터는 읽을 때 가입 시각으로 대신한다.
INSERT INTO "character_milestones" ("user_id", "kind", "ref", "occurred_at")
SELECT "user_id", 'character_created', '', min("created_at")
FROM "server_feed"
WHERE "type" = 'newcomer'
GROUP BY "user_id"
ON CONFLICT DO NOTHING;
