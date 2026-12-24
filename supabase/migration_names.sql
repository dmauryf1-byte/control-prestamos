-- Display name per account (shown instead of the email). Set the values in the SQL editor:
-- update allowed_users set name = '...' where email = '...';
alter table allowed_users add column if not exists name text;
