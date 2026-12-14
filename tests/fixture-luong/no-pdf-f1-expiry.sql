-- Optional: only on the fresh F1 expiry fixture, after seed.sql. Never on the
-- shared no-PDF run: the expired INVITE is itself a source for ADMIN Today.
\set ON_ERROR_STOP on
\getenv run_id QC_RUN_ID
\getenv fixture_db QC_PG_DB
\getenv expiry QC_F1_EXPIRY
BEGIN;
SELECT current_database() = :'fixture_db' AND :'fixture_db' = 'qc_luong_' || :'run_id'
       AND current_user = 'postgres' AND :'run_id' ~ '^[a-z0-9]{8,16}$' AND :'expiry' = '1' AS valid \gset
\if :valid
\else
  SELECT 1/0;
\endif

CREATE FUNCTION pg_temp.qc_expiry_id(width int, n int) RETURNS uuid LANGUAGE SQL IMMUTABLE AS $$
  SELECT ('20000000-0000-7000-8000-' || lpad((width * 100 + n)::text, 12, '0'))::uuid
$$;

-- Use a seeded password hash for the unverified student, no plaintext data.
INSERT INTO users(id,email,password_hash,full_name,role,status)
SELECT pg_temp.qc_expiry_id(w,70), :'run_id'||'-'||w||'-verify-expired@fixture.invalid',
       base.password_hash,'Sinh viên fixture xác minh hết hạn','STUDENT','ACTIVE'
FROM (VALUES (1440),(375)) widths(w) JOIN users base ON base.id=pg_temp.qc_expiry_id(w,3);
INSERT INTO users(id,email,full_name,role,status)
SELECT pg_temp.qc_expiry_id(w,71), :'run_id'||'-'||w||'-invite-expired@fixture.invalid',
       'Trợ giảng fixture lời mời hết hạn','TA','INVITED'
FROM (VALUES (1440),(375)) widths(w);

-- Purpose and lifetime match the real links; only issuance time is in the past.
-- Use known synthetic strings but only write their SHA-256 hashes to the DB.
INSERT INTO auth_tokens(user_id,kind,token_hash,created_at,expires_at,created_by)
SELECT pg_temp.qc_expiry_id(w,n),kind::auth_token_kind,
       encode(digest(:'run_id'||'-'||w||'-'||purpose||'-expired-fixture-token','sha256'),'hex'),
       now()-lifetime-interval '2 minutes', now()-interval '2 minutes',
       CASE WHEN purpose='invite' THEN pg_temp.qc_expiry_id(w,6) END
FROM (VALUES (1440),(375)) widths(w) CROSS JOIN (VALUES
  (70,'verify','VERIFY_EMAIL',interval '24 hours'),
  (71,'invite','INVITE',interval '72 hours'),
  (3,'reset','RESET_PASSWORD',interval '30 minutes')
) v(n,purpose,kind,lifetime);
COMMIT;
