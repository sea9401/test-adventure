-- 회원 탈퇴가 economy_events 수십만 행을 한 문장에서 고쳐 쓰느라 끝나지 않고, 그동안 잡은
-- 잠금으로 다른 계정의 요청까지 막던 문제(2026-12-07)를 고친다.
-- 순서가 중요하다. 색인 생성은 표를 한 번 훑으므로 economy_events 쓰기만 잠그는 동안 먼저
-- 끝내고, users 표까지 잠그는 외래 키 제거는 맨 마지막에 둬서 그 잠금이 바로 풀리게 한다.
CREATE INDEX "economy_events_counterparty_idx" ON "economy_events" USING btree ("counterparty_user_id") WHERE "economy_events"."counterparty_user_id" is not null;--> statement-breakpoint
ALTER TABLE "storage_deletion_queue" DROP CONSTRAINT "storage_deletion_queue_kind_check";--> statement-breakpoint
ALTER TABLE "storage_deletion_queue" ADD CONSTRAINT "storage_deletion_queue_kind_check" CHECK ("storage_deletion_queue"."kind" in ('profile_user', 'feedback_image', 'guild', 'economy_events_user'));--> statement-breakpoint
ALTER TABLE "economy_events" DROP CONSTRAINT "economy_events_user_id_users_id_fk";
