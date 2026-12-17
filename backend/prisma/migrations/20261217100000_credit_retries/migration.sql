-- Credit retry schedule and account deletion.
ALTER TABLE "topups" ADD COLUMN "next_credit_at" TIMESTAMPTZ(3);
CREATE INDEX "topups_status_next_credit_at_idx" ON "topups"("status", "next_credit_at");
ALTER TABLE "users" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);
