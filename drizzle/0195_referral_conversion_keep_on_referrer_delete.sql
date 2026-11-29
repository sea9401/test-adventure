ALTER TABLE "referral_conversions" DROP CONSTRAINT "referral_conversions_referrer_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "referral_conversions" DROP CONSTRAINT "referral_conversions_referral_code_referral_codes_code_fk";
--> statement-breakpoint
ALTER TABLE "referral_conversions" ALTER COLUMN "referrer_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_conversions" ALTER COLUMN "referral_code" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_conversions" ADD CONSTRAINT "referral_conversions_referrer_user_id_users_id_fk" FOREIGN KEY ("referrer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_conversions" ADD CONSTRAINT "referral_conversions_referral_code_referral_codes_code_fk" FOREIGN KEY ("referral_code") REFERENCES "public"."referral_codes"("code") ON DELETE set null ON UPDATE no action;