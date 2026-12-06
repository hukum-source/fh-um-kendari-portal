-- Pemeriksaan metadata saja. Jalankan melalui editor SQL proyek yang benar.
-- Tidak membaca isi profil, pesan, berkas, token, atau jawaban mahasiswa.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '15s';

-- Inventaris semua tabel aplikasi, termasuk modul serupa dengan nama berbeda.
SELECT n.nspname AS schema_name, c.relname AS object_name, c.relkind,
       c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('public','storage') AND c.relkind IN ('r','p','v','m')
ORDER BY 1,2;

SELECT table_schema,table_name,column_name,data_type,udt_name,is_nullable
FROM information_schema.columns WHERE table_schema='public'
ORDER BY table_name,ordinal_position;

SELECT n.nspname,c.relname,k.conname,k.contype,pg_get_constraintdef(k.oid) AS definition
FROM pg_constraint k JOIN pg_class c ON k.conrelid=c.oid
JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
ORDER BY 2,3;
SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY 1,2;

SELECT schemaname,tablename,policyname,roles,cmd,permissive,qual,with_check
FROM pg_policies WHERE schemaname IN ('public','storage') ORDER BY 1,2,3;
SELECT table_schema,table_name,grantee,privilege_type
FROM information_schema.table_privileges
WHERE table_schema IN ('public','storage') AND grantee IN ('anon','authenticated','PUBLIC')
ORDER BY 1,2,3;
SELECT p.oid::regprocedure AS routine,p.prosecdef AS security_definer,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prokind='f' ORDER BY 1;
SELECT event_object_table,trigger_name,event_manipulation,action_timing
FROM information_schema.triggers WHERE event_object_schema='public' ORDER BY 1,2;
SELECT t.typname,e.enumlabel FROM pg_type t JOIN pg_enum e ON t.oid=e.enumtypid
JOIN pg_namespace n ON t.typnamespace=n.oid WHERE n.nspname='public' ORDER BY 1,e.enumsortorder;
SELECT id,public,file_size_limit,allowed_mime_types FROM storage.buckets ORDER BY id;
SELECT pubname,schemaname,tablename FROM pg_publication_tables
WHERE pubname='supabase_realtime' ORDER BY 2,3;
ROLLBACK;
