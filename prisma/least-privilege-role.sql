-- ============================================================================
-- Least-Privilege Database Role Setup for Eng Academy (PostgreSQL / Neon)
-- ============================================================================
-- Purpose:
--   Separate schema migrations (owner role: neondb_owner) from runtime web app
--   traffic (restricted role: eng_app_runtime) so the live web application CANNOT
--   DROP tables, TRUNCATE data, ALTER schemas, or create roles even in worst-case.
--
-- Usage:
--   1) Replace 'CHANGE_ME_STRONG_RANDOM_PASSWORD' with a strong generated password.
--   2) Execute this script once in Neon SQL Editor using the owner role.
--   3) Update DATABASE_URL in Vercel Environment Variables to use eng_app_runtime
--      with the Neon pooler hostname (e.g. ...-pooler...neon.tech/neondb?sslmode=require).
--   4) Keep DIRECT_URL / migrations using neondb_owner locally only when running prisma db push.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eng_app_runtime') THEN
    CREATE ROLE eng_app_runtime
      LOGIN
      PASSWORD 'CHANGE_ME_STRONG_RANDOM_PASSWORD'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION;
  END IF;
END
$$;

REVOKE ALL ON DATABASE neondb FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

GRANT CONNECT ON DATABASE neondb TO eng_app_runtime;
GRANT USAGE ON SCHEMA public TO eng_app_runtime;

-- Runtime app ONLY gets DML permissions (SELECT, INSERT, UPDATE, DELETE) — NO TRUNCATE / DROP / ALTER
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM eng_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO eng_app_runtime;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM eng_app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO eng_app_runtime;

-- Ensure future tables created by neondb_owner also grant only DML to eng_app_runtime
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  REVOKE ALL ON TABLES FROM eng_app_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO eng_app_runtime;

ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO eng_app_runtime;
