-- Paste this in the Supabase SQL editor. It marks the named operator accounts as admin.
-- The app also does this on their first admin visit, using the signed-in session email.
-- It does not create passwords and it does not grant access to anyone else.

update public.profiles as profile
set role = 'admin'
from auth.users as account
where profile.id = account.id
  and lower(account.email) in (
    'amann2rao@gmail.com',
    'trumbakeshwardatt123@gmail.com',
    'trumbakeshwardatt@gmail.com',
    'gtrgamma@gmail.com'
  );
