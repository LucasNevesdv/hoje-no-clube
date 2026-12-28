SELECT json_build_object(
  'sampledAt',clock_timestamp(),
  'pid',pid,
  'applicationName',application_name,
  'state',state,
  'waitEventType',wait_event_type,
  'waitEvent',wait_event,
  'queryStart',query_start,
  'transactionStart',xact_start,
  'activeMs',round(1000*extract(epoch FROM clock_timestamp()-query_start)),
  'query',left(query,300)
)::text
FROM pg_stat_activity
WHERE datname='gestor_futebol_test'
  AND pid<>pg_backend_pid()
  AND state='active'
  AND query ~* '^\s*COMMIT'
ORDER BY pid;
\watch 1
