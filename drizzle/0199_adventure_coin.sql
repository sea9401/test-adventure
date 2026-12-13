CREATE TABLE "adventure_coin_accounts" (
	"user_id" text PRIMARY KEY NOT NULL,
	"balance" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "adventure_coin_accounts_balance_nonnegative" CHECK ("adventure_coin_accounts"."balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "adventure_coin_ledger" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_key" text NOT NULL,
	"user_id" text,
	"kind" text NOT NULL,
	"source_id" text,
	"delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"detail" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "adventure_coin_ledger_balance_nonnegative" CHECK ("adventure_coin_ledger"."balance_after" >= 0)
);
--> statement-breakpoint
CREATE TABLE "adventure_coin_weeks" (
	"id" text PRIMARY KEY NOT NULL,
	"settled_at" timestamp DEFAULT now() NOT NULL,
	"participants" integer DEFAULT 0 NOT NULL,
	"total_coins" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mastery_tower_weekly_bests" (
	"week_id" text NOT NULL,
	"user_id" text NOT NULL,
	"best_floor" integer NOT NULL,
	"reached_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mastery_tower_weekly_bests_week_id_user_id_pk" PRIMARY KEY("week_id","user_id"),
	CONSTRAINT "mastery_tower_weekly_bests_floor_positive" CHECK ("mastery_tower_weekly_bests"."best_floor" > 0)
);
--> statement-breakpoint
ALTER TABLE "adventure_coin_accounts" ADD CONSTRAINT "adventure_coin_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adventure_coin_ledger" ADD CONSTRAINT "adventure_coin_ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mastery_tower_weekly_bests" ADD CONSTRAINT "mastery_tower_weekly_bests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "adventure_coin_ledger_event_key_unique" ON "adventure_coin_ledger" USING btree ("event_key");--> statement-breakpoint
CREATE INDEX "adventure_coin_ledger_user_id_idx" ON "adventure_coin_ledger" USING btree ("user_id","id" DESC);--> statement-breakpoint
CREATE INDEX "mastery_tower_weekly_bests_week_rank_idx" ON "mastery_tower_weekly_bests" USING btree ("week_id","best_floor" DESC,"reached_at");--> statement-breakpoint
-- 배포하는 주에 이미 오른 숙련의 탑 주간 최고층을 옮긴다. 이 주의 주화 순위가 배포 뒤에 오른
-- 사람만으로 매겨지지 않게 한다. 오른 시각은 알 수 없어 탑 저장이 마지막으로 바뀐 시각을 쓴다.
INSERT INTO "mastery_tower_weekly_bests" ("week_id", "user_id", "best_floor", "reached_at")
SELECT "value"->>'weekStartedAt', "user_id", ("value"->>'weekBestFloor')::integer, "updated_at"
FROM "saves_kv"
WHERE "key" = 'mastery-tower.v1'
  AND "value"->>'weekStartedAt' = to_char(date_trunc('week', now() AT TIME ZONE 'Asia/Seoul'), 'YYYY-MM-DD')
  AND ("value"->>'weekBestFloor') ~ '^[0-9]+$'
  AND ("value"->>'weekBestFloor')::integer > 0
ON CONFLICT DO NOTHING;
