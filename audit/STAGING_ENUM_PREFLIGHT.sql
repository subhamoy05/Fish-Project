-- Fresh isolated databases only. Run after 202612110002 and commit before 202612140003.
alter type public.app_role add value if not exists 'operations_manager';
alter type public.app_role add value if not exists 'super_admin';
