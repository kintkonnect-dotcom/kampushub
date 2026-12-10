-- KAMPUSHUB Migration 0006: Harden Function Search Path & SECURITY DEFINER Execution Privileges

ALTER FUNCTION public.set_updated_at() SET search_path = public;

-- Trigger functions never need direct RPC execution from anon or authenticated
REVOKE ALL ON FUNCTION public.enforce_profile_column_security() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Ledger RPCs are strictly server-only (called via service_role in src/lib/ledger/service.ts)
REVOKE ALL ON FUNCTION public.ensure_ledger_account(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_ledger_account(UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.get_account_balance_kobo(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_account_balance_kobo(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.get_seller_balances(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_seller_balances(UUID, TEXT) TO service_role;

-- Role helpers are used by authenticated RLS policies; block anon RPC probing
REVOKE ALL ON FUNCTION public.has_role(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_admin(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin(UUID) TO authenticated, service_role;
