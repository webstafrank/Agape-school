-- Rows in every table, to compare a restored copy with the original (docs/backups.md):
--   psql "ADDRESS" -X -A -t -f backend/bin/table-counts.sql
-- Leaves out sign-in sessions and rate-limit counters, which change every minute.
SELECT table_name,
       (xpath('/row/n/text()',
              query_to_xml(format('SELECT count(*) AS n FROM %I.%I', table_schema, table_name), false, true, '')))[1]
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
  AND table_name NOT IN ('django_cache', 'django_session')
ORDER BY table_name;
