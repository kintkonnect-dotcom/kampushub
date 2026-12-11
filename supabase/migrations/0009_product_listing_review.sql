ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_status_check;

ALTER TABLE public.products
  ADD CONSTRAINT products_status_check
    CHECK (status IN ('draft', 'pending', 'active', 'paused', 'sold_out', 'suspended', 'rejected'));

GRANT SELECT ON TABLE
  public.categories,
  public.products,
  public.product_images,
  public.universities
TO anon, authenticated;

GRANT SELECT (id, full_name, bio, verification_status, created_at)
  ON TABLE public.profiles TO anon;
GRANT SELECT ON TABLE public.profiles TO authenticated;

GRANT UPDATE (full_name, phone, bio, university_id, onboarding_completed, verification_status)
  ON TABLE public.profiles TO authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.profile_education TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.user_roles TO authenticated;
GRANT SELECT, INSERT ON TABLE public.verification_requests TO authenticated;
