-- KAMPUSHUB Row Level Security, Auth Profile Trigger & Balance Functions

-- ============================================================================
-- 1. ROLE CHECK HELPERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.has_role(p_user_id UUID, p_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = p_user_id AND role = p_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(p_user_id, 'admin');
$$;

-- Non-exposed schema for internal RLS membership helpers (not exposed via PostgREST Data API)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_conversation_participant(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id
      AND cp.user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION private.conversation_has_participants(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id
  );
$$;

REVOKE ALL ON FUNCTION private.is_conversation_participant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_conversation_participant(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION private.conversation_has_participants(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.conversation_has_participants(UUID) TO authenticated, service_role;

-- Prevent non-admin users from self-modifying privileged profile columns via REST API
CREATE OR REPLACE FUNCTION public.enforce_profile_column_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL OR public.is_admin(v_uid) THEN
    RETURN NEW;
  END IF;

  IF OLD.is_suspended THEN
    RAISE EXCEPTION 'Suspended profiles cannot be updated by the user.';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
     OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason THEN
    RAISE EXCEPTION 'Cannot modify privileged profile fields.';
  END IF;

  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NOT (OLD.verification_status IN ('unverified', 'rejected') AND NEW.verification_status = 'pending') THEN
      RAISE EXCEPTION 'Cannot self-assign verification status.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_column_security ON public.profiles;
CREATE TRIGGER trg_profiles_column_security
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_column_security();

CREATE INDEX IF NOT EXISTS idx_conversation_participants_user
  ON public.conversation_participants(user_id, conversation_id);
CREATE INDEX IF NOT EXISTS idx_verification_requests_user
  ON public.verification_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_requester
  ON public.bookings(requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_provider_or_agent
  ON public.bookings(provider_or_agent_id, created_at DESC);

-- ============================================================================
-- 2. AUTH SIGNUP PROFILE TRIGGER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
BEGIN
  v_full_name := COALESCE(
    NEW.raw_user_meta_data ->> 'full_name',
    split_part(COALESCE(NEW.email, 'Campus User'), '@', 1)
  );

  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, v_full_name, COALESCE(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;

  -- Every new user starts with 'buyer' role; additional non-admin roles are selected during onboarding.
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'buyer')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 3. LEDGER ACCOUNT & SELLER BALANCE HELPERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.ensure_ledger_account(
  p_owner_id UUID,
  p_account_type TEXT,
  p_currency TEXT DEFAULT 'NGN'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT id INTO v_id
  FROM public.ledger_accounts
  WHERE owner_id IS NOT DISTINCT FROM p_owner_id
    AND account_type = p_account_type
    AND currency = p_currency;

  IF v_id IS NULL THEN
    INSERT INTO public.ledger_accounts (owner_id, account_type, currency)
    VALUES (p_owner_id, p_account_type, p_currency)
    ON CONFLICT (owner_id, account_type, currency) DO NOTHING
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      SELECT id INTO v_id
      FROM public.ledger_accounts
      WHERE owner_id IS NOT DISTINCT FROM p_owner_id
        AND account_type = p_account_type
        AND currency = p_currency;
    END IF;
  END IF;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_account_balance_kobo(p_account_id UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT SUM(amount_kobo) FROM public.ledger_entries WHERE credit_account_id = p_account_id), 0
  ) - COALESCE(
    (SELECT SUM(amount_kobo) FROM public.ledger_entries WHERE debit_account_id = p_account_id), 0
  );
$$;

CREATE OR REPLACE FUNCTION public.get_seller_balances(p_seller_id UUID, p_currency TEXT DEFAULT 'NGN')
RETURNS TABLE (
  pending_kobo BIGINT,
  available_kobo BIGINT,
  withdrawn_kobo BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH accts AS (
    SELECT id, account_type
    FROM public.ledger_accounts
    WHERE owner_id = p_seller_id AND currency = p_currency
  )
  SELECT
    COALESCE((SELECT public.get_account_balance_kobo(id) FROM accts WHERE account_type = 'seller_pending'), 0) AS pending_kobo,
    COALESCE((SELECT public.get_account_balance_kobo(id) FROM accts WHERE account_type = 'seller_available'), 0) AS available_kobo,
    COALESCE((SELECT public.get_account_balance_kobo(id) FROM accts WHERE account_type = 'seller_withdrawn'), 0) AS withdrawn_kobo;
$$;

-- ============================================================================
-- 4. ENABLE ROW LEVEL SECURITY ON ALL TABLES
-- ============================================================================

ALTER TABLE public.universities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 5. RLS POLICIES
-- ============================================================================

-- Reference / public catalog tables
CREATE POLICY "Universities viewable by everyone" ON public.universities FOR SELECT USING (true);
CREATE POLICY "Admins manage universities" ON public.universities FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Categories viewable by everyone" ON public.categories FOR SELECT USING (true);
CREATE POLICY "Admins manage categories" ON public.categories FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Plans viewable by everyone" ON public.subscription_plans FOR SELECT USING (true);
CREATE POLICY "Admins manage plans" ON public.subscription_plans FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Settings viewable by authenticated" ON public.platform_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage settings" ON public.platform_settings FOR ALL TO authenticated USING (public.is_admin((SELECT auth.uid()))) WITH CHECK (public.is_admin((SELECT auth.uid())));

-- Profiles & roles
CREATE POLICY "Profiles viewable by everyone" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users update own non-privileged profile" ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id OR public.is_admin((SELECT auth.uid())))
  WITH CHECK ((SELECT auth.uid()) = id OR public.is_admin((SELECT auth.uid())));

CREATE POLICY "Roles viewable by everyone" ON public.user_roles FOR SELECT USING (true);
CREATE POLICY "Users can self-assign non-admin roles" ON public.user_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND role IN ('buyer', 'seller', 'service_provider', 'accommodation_agent', 'delivery_partner', 'university_staff')
  );
CREATE POLICY "Users can remove own non-admin roles" ON public.user_roles
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id AND role <> 'admin');
CREATE POLICY "Admins manage all roles" ON public.user_roles
  FOR ALL
  TO authenticated
  USING (public.is_admin((SELECT auth.uid())))
  WITH CHECK (public.is_admin((SELECT auth.uid())));

-- Verification requests
CREATE POLICY "Users view own verification requests" ON public.verification_requests
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Users submit own verification requests" ON public.verification_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND review_note IS NULL
    AND reviewed_at IS NULL
  );
CREATE POLICY "Admins review verification requests" ON public.verification_requests
  FOR UPDATE
  TO authenticated
  USING (public.is_admin((SELECT auth.uid())))
  WITH CHECK (public.is_admin((SELECT auth.uid())));

-- Products & images
CREATE POLICY "Active products viewable by everyone" ON public.products
  FOR SELECT USING (status = 'active' OR (SELECT auth.uid()) = seller_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Sellers create products" ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = seller_id AND public.has_role((SELECT auth.uid()), 'seller'));
CREATE POLICY "Sellers or admins update products" ON public.products
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = seller_id OR public.is_admin((SELECT auth.uid())))
  WITH CHECK ((SELECT auth.uid()) = seller_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Sellers or admins delete products" ON public.products
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = seller_id OR public.is_admin((SELECT auth.uid())));

CREATE POLICY "Product images viewable" ON public.product_images FOR SELECT USING (true);
CREATE POLICY "Sellers manage own product images" ON public.product_images
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND (p.seller_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid()))))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND (p.seller_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid()))))
  );

-- Services & images
CREATE POLICY "Active services viewable by everyone" ON public.services
  FOR SELECT USING (status = 'active' OR (SELECT auth.uid()) = provider_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Providers create services" ON public.services
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = provider_id AND public.has_role((SELECT auth.uid()), 'service_provider'));
CREATE POLICY "Providers or admins update services" ON public.services
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = provider_id OR public.is_admin((SELECT auth.uid())))
  WITH CHECK ((SELECT auth.uid()) = provider_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Providers or admins delete services" ON public.services
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = provider_id OR public.is_admin((SELECT auth.uid())));

CREATE POLICY "Service images viewable" ON public.service_images FOR SELECT USING (true);
CREATE POLICY "Providers manage own service images" ON public.service_images
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.services s WHERE s.id = service_id AND (s.provider_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid()))))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.services s WHERE s.id = service_id AND (s.provider_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid()))))
  );

-- Properties & images
CREATE POLICY "Available properties viewable by everyone" ON public.properties
  FOR SELECT USING (availability_status <> 'suspended' OR (SELECT auth.uid()) = agent_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Agents create properties" ON public.properties
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = agent_id AND public.has_role((SELECT auth.uid()), 'accommodation_agent'));
CREATE POLICY "Agents or admins update properties" ON public.properties
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = agent_id OR public.is_admin((SELECT auth.uid())))
  WITH CHECK ((SELECT auth.uid()) = agent_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Agents or admins delete properties" ON public.properties
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = agent_id OR public.is_admin((SELECT auth.uid())));

CREATE POLICY "Property images viewable" ON public.property_images FOR SELECT USING (true);
CREATE POLICY "Agents manage own property images" ON public.property_images
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.properties pr WHERE pr.id = property_id AND (pr.agent_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid()))))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.properties pr WHERE pr.id = property_id AND (pr.agent_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid()))))
  );

-- Conversations, participants, messages, offers (strictly participant-scoped)
CREATE POLICY "Participants view conversations" ON public.conversations
  FOR SELECT
  TO authenticated
  USING (private.is_conversation_participant(conversations.id));
CREATE POLICY "Authenticated create conversations" ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Participants view membership" ON public.conversation_participants
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR private.is_conversation_participant(conversation_participants.conversation_id)
  );
CREATE POLICY "Authenticated add participants" ON public.conversation_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin((SELECT auth.uid()))
    OR (
      user_id = (SELECT auth.uid())
      AND NOT private.conversation_has_participants(conversation_participants.conversation_id)
    )
    OR private.is_conversation_participant(conversation_participants.conversation_id)
  );

CREATE POLICY "Participants read messages" ON public.messages
  FOR SELECT
  TO authenticated
  USING (private.is_conversation_participant(messages.conversation_id));
CREATE POLICY "Participants send own messages" ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = sender_id
    AND private.is_conversation_participant(messages.conversation_id)
  );

CREATE POLICY "Participants view offers" ON public.offers
  FOR SELECT
  TO authenticated
  USING (proposer_id = (SELECT auth.uid()) OR recipient_id = (SELECT auth.uid()));
CREATE POLICY "Participants create offers" ON public.offers
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = proposer_id
    AND private.is_conversation_participant(offers.conversation_id)
  );

-- Orders, bookings, deliveries, reviews
CREATE POLICY "Buyers sellers admins view orders" ON public.orders
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = buyer_id OR (SELECT auth.uid()) = seller_id OR public.is_admin((SELECT auth.uid())));

CREATE POLICY "Order items viewable by order parties" ON public.order_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND (o.buyer_id = (SELECT auth.uid()) OR o.seller_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())))
    )
  );

CREATE POLICY "Booking parties or admins view bookings" ON public.bookings
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = requester_id OR (SELECT auth.uid()) = provider_or_agent_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Requesters create bookings" ON public.bookings
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = requester_id AND status = 'pending');

CREATE POLICY "Delivery visibility restricted" ON public.deliveries
  FOR SELECT USING (
    auth.uid() = partner_id
    OR (status = 'open' AND partner_id IS NULL AND public.has_role(auth.uid(), 'delivery_partner'))
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND (o.buyer_id = auth.uid() OR o.seller_id = auth.uid())
    )
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Reviews viewable by everyone" ON public.reviews FOR SELECT USING (true);
CREATE POLICY "Authenticated create own reviews" ON public.reviews
  FOR INSERT WITH CHECK (auth.uid() = reviewer_id);

-- Financial & subscriptions (client read-only for owner/admin; mutations server-only)
CREATE POLICY "Users view own subscriptions" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "Users view own payments" ON public.payments
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "Admins view payment events" ON public.payment_events
  FOR SELECT USING (public.is_admin(auth.uid()));

CREATE POLICY "Sellers view own ledger accounts" ON public.ledger_accounts
  FOR SELECT USING (auth.uid() = owner_id OR public.is_admin(auth.uid()));

CREATE POLICY "Sellers view own ledger entries" ON public.ledger_entries
  FOR SELECT USING (
    public.is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.ledger_accounts la
      WHERE (la.id = debit_account_id OR la.id = credit_account_id) AND la.owner_id = auth.uid()
    )
  );

CREATE POLICY "Sellers view own withdrawals" ON public.withdrawal_requests
  FOR SELECT USING (auth.uid() = seller_id OR public.is_admin(auth.uid()));

CREATE POLICY "Sellers view own payouts" ON public.payout_records
  FOR SELECT USING (auth.uid() = seller_id OR public.is_admin(auth.uid()));

-- Notifications, reports, audit logs
CREATE POLICY "Users view own notifications" ON public.notifications
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users mark own notifications read" ON public.notifications
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Reporters and admins view reports" ON public.reports
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = reporter_id OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "Users submit reports" ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = reporter_id
    AND status = 'open'
    AND admin_note IS NULL
    AND resolved_by IS NULL
    AND resolved_at IS NULL
  );
CREATE POLICY "Admins update reports" ON public.reports
  FOR UPDATE TO authenticated
  USING (public.is_admin((SELECT auth.uid())))
  WITH CHECK (public.is_admin((SELECT auth.uid())));

CREATE POLICY "Admins view audit logs" ON public.audit_logs
  FOR SELECT TO authenticated USING (public.is_admin((SELECT auth.uid())));
