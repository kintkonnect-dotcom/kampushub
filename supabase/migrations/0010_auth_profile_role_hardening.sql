-- Restrict profile visibility and prevent users from self-assigning operational roles.
-- Requires the profile_education relation introduced by migration 0007.

BEGIN;

REVOKE UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (
  id,
  full_name,
  email,
  phone,
  avatar_url,
  bio,
  university_id,
  verification_status,
  verified_at,
  is_suspended,
  suspended_reason,
  onboarding_completed,
  created_at,
  updated_at
) ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE SELECT (
  id,
  full_name,
  email,
  phone,
  avatar_url,
  bio,
  university_id,
  verification_status,
  verified_at,
  is_suspended,
  suspended_reason,
  onboarding_completed,
  created_at,
  updated_at
) ON TABLE public.profiles FROM PUBLIC, anon;

GRANT UPDATE (
  full_name,
  phone,
  avatar_url,
  bio,
  university_id,
  onboarding_completed
) ON TABLE public.profiles TO authenticated;
GRANT SELECT (
  id,
  full_name,
  bio,
  verification_status,
  created_at
) ON TABLE public.profiles TO anon;

REVOKE SELECT ON TABLE public.user_roles FROM PUBLIC, anon;

DROP POLICY IF EXISTS "Profiles viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Profiles select owner or admin" ON public.profiles;
DROP POLICY IF EXISTS "Profiles public seller card" ON public.profiles;

CREATE POLICY "Profiles select owner or admin"
ON public.profiles
FOR SELECT TO authenticated
USING (
  (SELECT auth.uid()) = id
  OR public.is_admin((SELECT auth.uid()))
);

CREATE POLICY "Profiles public seller card"
ON public.profiles
FOR SELECT TO anon
USING (
  EXISTS (
    SELECT 1
    FROM public.products AS p
    WHERE p.seller_id = profiles.id
      AND p.status = 'active'
  )
);

DROP POLICY IF EXISTS "Users update own non-privileged profile" ON public.profiles;
DROP POLICY IF EXISTS "Profiles update own permitted fields" ON public.profiles;

CREATE POLICY "Profiles update own permitted fields"
ON public.profiles
FOR UPDATE TO authenticated
USING (
  (SELECT auth.uid()) = id
  OR public.is_admin((SELECT auth.uid()))
)
WITH CHECK (
  (SELECT auth.uid()) = id
  OR public.is_admin((SELECT auth.uid()))
);

CREATE OR REPLACE FUNCTION public.enforce_profile_column_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid UUID;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authenticated user context is required.';
  END IF;

  IF public.is_admin(v_uid) THEN
    RETURN NEW;
  END IF;

  IF OLD.is_suspended THEN
    RAISE EXCEPTION 'Suspended profiles cannot be updated by the user.';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.verification_status IS DISTINCT FROM OLD.verification_status
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
     OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN
    RAISE EXCEPTION 'Cannot modify protected profile fields.';
  END IF;

  IF NEW.onboarding_completed IS DISTINCT FROM OLD.onboarding_completed THEN
    IF OLD.onboarding_completed
       OR NEW.onboarding_completed IS NOT TRUE
       OR NEW.university_id IS NULL
       OR NOT EXISTS (
         SELECT 1
         FROM public.profile_education AS e
         WHERE e.user_id = v_uid
           AND length(btrim(e.department)) BETWEEN 2 AND 100
           AND length(btrim(e.faculty)) BETWEEN 2 AND 100
           AND length(btrim(e.course_programme)) BETWEEN 2 AND 120
           AND length(btrim(e.study_level)) BETWEEN 2 AND 60
       ) THEN
      RAISE EXCEPTION 'Complete institution and academic details before completing onboarding.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS "Roles viewable by everyone" ON public.user_roles;
DROP POLICY IF EXISTS "Users can self-assign non-admin roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can remove own non-admin roles" ON public.user_roles;
DROP POLICY IF EXISTS "Roles select own or admin" ON public.user_roles;
DROP POLICY IF EXISTS "Users self-manage buyer and seller roles" ON public.user_roles;

CREATE POLICY "Roles select own or admin"
ON public.user_roles
FOR SELECT TO authenticated
USING (
  (SELECT auth.uid()) = user_id
  OR public.is_admin((SELECT auth.uid()))
);

CREATE POLICY "Users self-manage buyer and seller roles"
ON public.user_roles
FOR INSERT TO authenticated
WITH CHECK (
  (SELECT auth.uid()) = user_id
  AND role IN ('buyer', 'seller')
);

CREATE POLICY "Users remove own buyer and seller roles"
ON public.user_roles
FOR DELETE TO authenticated
USING (
  (SELECT auth.uid()) = user_id
  AND role IN ('buyer', 'seller')
);

COMMIT;
