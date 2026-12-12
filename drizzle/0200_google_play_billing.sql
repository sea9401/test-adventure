ALTER TABLE "museun_coin_payment_orders" ADD COLUMN "provider" text DEFAULT 'toss' NOT NULL;--> statement-breakpoint
ALTER TABLE "museun_coin_payment_orders" ADD COLUMN "purchase_token" text;--> statement-breakpoint
ALTER TABLE "museun_coin_payment_orders" ADD COLUMN "provider_order_id" text;--> statement-breakpoint
ALTER TABLE "museun_coin_payment_orders" ADD COLUMN "consumed_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "museun_coin_payment_orders_purchase_token_unique" ON "museun_coin_payment_orders" USING btree ("purchase_token");--> statement-breakpoint
ALTER TABLE "museun_coin_payment_orders" ADD CONSTRAINT "museun_coin_payment_orders_provider_valid" CHECK ("museun_coin_payment_orders"."provider" IN ('toss', 'google_play'));