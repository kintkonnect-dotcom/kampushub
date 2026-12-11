-- Authenticated account loading reads these tables through the Supabase Data API.
-- RLS policies still restrict which rows authenticated users can access.
GRANT SELECT ON TABLE
  public.profiles,
  public.universities,
  public.user_roles,
  public.profile_education
TO authenticated;
