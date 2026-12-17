-- Sprint 12 (FEAT-thread-discussion SRS §5): migration của CẢ sprint — nhánh trả lời một cấp, trạng thái `@AI` theo bài, câu hay nhất, bảng tag, lý do QUOTA / OUT_OF_SCOPE.
-- ALTER hai bảng forum_* là ngoại lệ có chủ ý (T-5), như 00012. Mọi cột mới cho phép NULL: bài cũ không phải chuyển đổi (parent_id NULL = bài cấp đầu).
-- Đường lùi chính là lùi ảnh gateway / worker và GIỮ migration (SRS §5.14); `Down` chỉ chạy khi chưa có dữ liệu của tính năng mới.

-- +goose Up
-- Không lấy được khoá thì dừng, không treo cả lớp (TLR-19). Đổi chỉ mục duy nhất khoá ghi bảng trong lúc dựng.
SET LOCAL lock_timeout = '5s';

-- 5.2 forum_posts: nhánh + trạng thái `@AI` --------------------------------------------------------------------------------------
ALTER TABLE forum_posts
    ADD COLUMN parent_id       uuid,
    ADD COLUMN reply_to_id     uuid,
    ADD COLUMN ask_state       thread_ai_state,
    ADD COLUMN ask_skip_reason text,
    ADD COLUMN ask_at          timestamptz,
    ADD COLUMN ask_attempt_id  uuid,
    ADD COLUMN ai_started_at   timestamptz,
    ADD COLUMN ai_quota_day    date,
    ADD COLUMN body_escaped    boolean;

-- Đích cho ba khoá ngoại nhiều cột: cha / bài được trả lời / câu hay nhất luôn cùng lớp, cùng câu hỏi. `ON DELETE NO ACTION`: SET NULL trên khoá nhiều cột sẽ xoá rỗng cả course_id (TLR-19).
ALTER TABLE forum_posts
    ADD CONSTRAINT forum_posts_thread_id_key UNIQUE (course_id, thread_id, id),
    ADD CONSTRAINT forum_posts_parent_fkey FOREIGN KEY (course_id, thread_id, parent_id) REFERENCES forum_posts (course_id, thread_id, id),
    ADD CONSTRAINT forum_posts_reply_to_fkey FOREIGN KEY (course_id, thread_id, reply_to_id) REFERENCES forum_posts (course_id, thread_id, id),
    ADD CONSTRAINT forum_posts_branch_chk CHECK ((parent_id IS NULL) = (reply_to_id IS NULL) AND parent_id IS DISTINCT FROM id),
    ADD CONSTRAINT forum_posts_ask_chk CHECK (
        (ask_state IS NULL OR kind = 'HUMAN')
        AND ((ask_skip_reason IS NOT NULL) = (ask_state IS NOT DISTINCT FROM 'SKIPPED'))
        AND (ask_skip_reason IS NULL OR ask_skip_reason IN ('QUOTA', 'THREAD_CAP', 'OUT_OF_SCOPE', 'NO_CONTEXT', 'LOW_SCORE', 'LLM_UNAVAILABLE', 'SYSTEM_CAP'))
        AND ((ask_at IS NOT NULL) = (ask_state IS NOT NULL))
        AND ((ask_attempt_id IS NOT NULL) = (ask_state IS NOT NULL))),
    -- S14: dạng đã thoát dài tới 16.000 ký tự; chữ cũ (body_escaped NULL) vẫn 8.000.
    DROP CONSTRAINT forum_posts_body_chk,
    ADD CONSTRAINT forum_posts_body_chk CHECK (char_length(body) BETWEEN 1 AND CASE WHEN body_escaped IS TRUE THEN 16000 ELSE 8000 END);

-- Chặn cấp thứ ba ở tầng DB (US-TH-01 AC9). An toàn khi chạy song song vì hai cột nhánh cố định sau khi chèn (TLR-19).
-- +goose StatementBegin
CREATE FUNCTION forum_posts_branch_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.parent_id IS DISTINCT FROM OLD.parent_id OR NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id THEN
            RAISE EXCEPTION 'forum_posts: parent_id, reply_to_id không đổi được sau khi chèn' USING ERRCODE = '23514', CONSTRAINT = 'forum_posts_branch_guard';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.parent_id IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM forum_posts WHERE id = NEW.parent_id AND course_id = NEW.course_id AND thread_id = NEW.thread_id AND parent_id IS NULL) THEN
            RAISE EXCEPTION 'forum_posts: bài cha phải là bài cấp đầu của cùng câu hỏi' USING ERRCODE = '23514', CONSTRAINT = 'forum_posts_branch_guard';
        END IF;
        IF NEW.reply_to_id IS DISTINCT FROM NEW.parent_id AND NOT EXISTS (
            SELECT 1 FROM forum_posts WHERE id = NEW.reply_to_id AND course_id = NEW.course_id AND thread_id = NEW.thread_id AND parent_id = NEW.parent_id) THEN
            RAISE EXCEPTION 'forum_posts: bài được trả lời phải là đầu nhánh hoặc con của nhánh đó' USING ERRCODE = '23514', CONSTRAINT = 'forum_posts_branch_guard';
        END IF;
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER forum_posts_branch_guard_ins BEFORE INSERT ON forum_posts FOR EACH ROW EXECUTE FUNCTION forum_posts_branch_guard();
CREATE TRIGGER forum_posts_branch_guard_upd BEFORE UPDATE OF parent_id, reply_to_id ON forum_posts FOR EACH ROW EXECUTE FUNCTION forum_posts_branch_guard();

-- 5.3 chỉ mục ---------------------------------------------------------------------------------------------------------------------
-- Câu AI đầu = câu AI có parent_id NULL; mỗi bài gọi AI có một câu AI trả lời.
DROP INDEX forum_posts_one_ai_key;
CREATE UNIQUE INDEX forum_posts_one_ai_key ON forum_posts (thread_id) WHERE kind = 'AI' AND verification_state <> 'REJECTED' AND parent_id IS NULL;
CREATE UNIQUE INDEX forum_posts_one_ai_reply_key ON forum_posts (reply_to_id) WHERE kind = 'AI' AND verification_state <> 'REJECTED' AND reply_to_id IS NOT NULL;
CREATE INDEX forum_posts_root_idx ON forum_posts (course_id, thread_id, created_at, id) WHERE parent_id IS NULL;
CREATE INDEX forum_posts_branch_idx ON forum_posts (course_id, parent_id, created_at, id) WHERE parent_id IS NOT NULL;
-- Việc `@AI`: AskLoad tìm bài theo mã lượt (duy nhất vì mỗi lượt sinh mã mới); ExpireAsks quét lượt PENDING theo ask_at mỗi phút. Điều kiện chỉ mục khớp từng chữ truy vấn.
CREATE UNIQUE INDEX forum_posts_ask_attempt_key ON forum_posts (ask_attempt_id) WHERE ask_attempt_id IS NOT NULL;
CREATE INDEX forum_posts_ask_pending_idx ON forum_posts (ask_at, id) WHERE kind = 'HUMAN' AND ask_state = 'PENDING' AND deleted_at IS NULL;

-- 5.4 forum_threads: câu hay nhất, lượt AI của câu AI đầu ---------------------------------------------------------------------------
ALTER TABLE forum_threads
    ADD COLUMN best_post_id   uuid,
    ADD COLUMN best_by        uuid,
    ADD COLUMN best_at        timestamptz,
    ADD COLUMN ai_quota_day   date,
    ADD COLUMN ai_started_at  timestamptz,
    ADD COLUMN body_escaped   boolean;
ALTER TABLE forum_threads
    ADD CONSTRAINT forum_threads_best_by_fkey FOREIGN KEY (best_by) REFERENCES users (id),
    ADD CONSTRAINT forum_threads_best_post_fkey FOREIGN KEY (course_id, id, best_post_id) REFERENCES forum_posts (course_id, thread_id, id),
    ADD CONSTRAINT forum_threads_best_chk CHECK ((best_post_id IS NULL) = (best_by IS NULL) AND (best_post_id IS NULL) = (best_at IS NULL)),
    DROP CONSTRAINT forum_threads_skip_chk,
    ADD CONSTRAINT forum_threads_skip_chk CHECK ((ai_state = 'SKIPPED') = (ai_skip_reason IS NOT NULL)
        AND (ai_skip_reason IS NULL OR ai_skip_reason IN ('NO_CONTEXT', 'LOW_SCORE', 'LLM_UNAVAILABLE', 'QUOTA', 'OUT_OF_SCOPE'))),
    DROP CONSTRAINT forum_threads_body_chk,
    ADD CONSTRAINT forum_threads_body_chk CHECK (char_length(body) BETWEEN 1 AND CASE WHEN body_escaped IS TRUE THEN 16000 ELSE 8000 END);

-- 5.6 forum_mentions --------------------------------------------------------------------------------------------------------------
-- Không cột nào chứa họ tên, MSSV hay enrollments.id. `post_id` NULL = tag trong nội dung câu hỏi.
CREATE TABLE forum_mentions (
    id         uuid        NOT NULL DEFAULT uuidv7(),
    course_id  uuid        NOT NULL,
    thread_id  uuid        NOT NULL,
    post_id    uuid,
    user_id    uuid        NOT NULL,
    slot       smallint    NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT forum_mentions_pkey PRIMARY KEY (id),
    CONSTRAINT forum_mentions_thread_fkey FOREIGN KEY (course_id, thread_id) REFERENCES forum_threads (course_id, id) ON DELETE CASCADE,
    CONSTRAINT forum_mentions_post_fkey FOREIGN KEY (course_id, thread_id, post_id) REFERENCES forum_posts (course_id, thread_id, id) ON DELETE CASCADE,
    CONSTRAINT forum_mentions_user_fkey FOREIGN KEY (course_id, user_id) REFERENCES enrollments (course_id, user_id),
    CONSTRAINT forum_mentions_slot_chk CHECK (slot BETWEEN 1 AND 5),
    CONSTRAINT forum_mentions_user_key UNIQUE NULLS NOT DISTINCT (thread_id, post_id, user_id),
    CONSTRAINT forum_mentions_slot_key UNIQUE NULLS NOT DISTINCT (thread_id, post_id, slot)
);
CREATE INDEX forum_mentions_user_idx ON forum_mentions (course_id, user_id);

-- 5.10 tính lại reply_count một lần: bài chưa xoá, chưa ẩn, không phải câu AI đã loại (TLR-6). Chỉ ghi hàng lệch.
UPDATE forum_threads t SET reply_count = c.n
FROM (SELECT t2.id, (SELECT count(*) FROM forum_posts p
                      WHERE p.course_id = t2.course_id AND p.thread_id = t2.id AND p.deleted_at IS NULL AND p.hidden_at IS NULL
                        AND p.verification_state <> 'REJECTED')::int AS n
      FROM forum_threads t2) c
WHERE c.id = t.id AND t.reply_count <> c.n;

-- +goose Down
SET LOCAL lock_timeout = '5s';

-- Có dữ liệu của tính năng mới thì dừng, không xoá âm thầm (S07, TLR-15).
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM forum_posts WHERE parent_id IS NOT NULL OR ask_state IS NOT NULL)
       OR EXISTS (SELECT 1 FROM forum_mentions)
       OR EXISTS (SELECT 1 FROM forum_threads WHERE best_post_id IS NOT NULL) THEN
        RAISE EXCEPTION 'thread_discussion: không lùi được, đã có bài trong nhánh, tag, câu hay nhất hoặc bài gọi AI; lùi ảnh gateway / worker và giữ migration';
    END IF;
END $$;
-- +goose StatementEnd

DROP TABLE forum_mentions;
DROP TRIGGER forum_posts_branch_guard_upd ON forum_posts;
DROP TRIGGER forum_posts_branch_guard_ins ON forum_posts;
DROP FUNCTION forum_posts_branch_guard();

DROP INDEX forum_posts_ask_pending_idx;
DROP INDEX forum_posts_ask_attempt_key;
DROP INDEX forum_posts_branch_idx;
DROP INDEX forum_posts_root_idx;
DROP INDEX forum_posts_one_ai_reply_key;
DROP INDEX forum_posts_one_ai_key;

-- Ràng buộc cũ không nhận hai lý do mới: ánh xạ trước khi dựng lại.
ALTER TABLE forum_threads DROP CONSTRAINT forum_threads_skip_chk, DROP CONSTRAINT forum_threads_body_chk, DROP CONSTRAINT forum_threads_best_chk;
UPDATE forum_threads SET ai_skip_reason = CASE ai_skip_reason WHEN 'QUOTA' THEN 'LLM_UNAVAILABLE' ELSE 'LOW_SCORE' END WHERE ai_skip_reason IN ('QUOTA', 'OUT_OF_SCOPE');
-- Bỏ thoát nội dung (không còn tag): `\\` → `\`, `\@{` → `@{` (§5.7).
UPDATE forum_threads SET body = regexp_replace(body, '\\(\\|@\{)', '\1', 'g') WHERE body_escaped IS TRUE;
ALTER TABLE forum_threads
    DROP COLUMN best_post_id, DROP COLUMN best_by, DROP COLUMN best_at, DROP COLUMN ai_quota_day, DROP COLUMN ai_started_at, DROP COLUMN body_escaped;
ALTER TABLE forum_threads
    ADD CONSTRAINT forum_threads_skip_chk CHECK ((ai_state = 'SKIPPED') = (ai_skip_reason IS NOT NULL) AND (ai_skip_reason IS NULL OR ai_skip_reason IN ('NO_CONTEXT', 'LOW_SCORE', 'LLM_UNAVAILABLE'))),
    ADD CONSTRAINT forum_threads_body_chk CHECK (char_length(body) BETWEEN 1 AND 8000);

ALTER TABLE forum_posts DROP CONSTRAINT forum_posts_body_chk;
UPDATE forum_posts SET body = regexp_replace(body, '\\(\\|@\{)', '\1', 'g') WHERE body_escaped IS TRUE;
ALTER TABLE forum_posts
    DROP COLUMN parent_id, DROP COLUMN reply_to_id, DROP COLUMN ask_state, DROP COLUMN ask_skip_reason, DROP COLUMN ask_at, DROP COLUMN ask_attempt_id,
    DROP COLUMN ai_started_at, DROP COLUMN ai_quota_day, DROP COLUMN body_escaped;
ALTER TABLE forum_posts
    DROP CONSTRAINT forum_posts_thread_id_key,
    ADD CONSTRAINT forum_posts_body_chk CHECK (char_length(body) BETWEEN 1 AND 8000);
CREATE UNIQUE INDEX forum_posts_one_ai_key ON forum_posts (thread_id) WHERE kind = 'AI' AND verification_state <> 'REJECTED';
