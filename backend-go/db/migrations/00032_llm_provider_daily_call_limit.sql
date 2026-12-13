-- Trần lượt gọi mỗi ngày của mô hình quyết định, ADMIN sửa được trên web (P-11-163). NULL = dùng LLM_DECISION_REAL_DAILY_CAP.

-- +goose Up
ALTER TABLE llm_providers ADD COLUMN daily_call_limit integer,
    ADD CONSTRAINT llm_providers_daily_call_chk CHECK (daily_call_limit IS NULL OR daily_call_limit BETWEEN 1 AND 1000000);

-- +goose Down
ALTER TABLE llm_providers DROP COLUMN daily_call_limit;
