-- Extend existing campus and ledger models; do not create duplicate wallet tables.

ALTER TABLE public.universities
  ADD COLUMN IF NOT EXISTS institution_type TEXT NOT NULL DEFAULT 'university',
  ADD COLUMN IF NOT EXISTS campus_name TEXT NOT NULL DEFAULT 'Main campus';

ALTER TABLE public.universities
  DROP CONSTRAINT IF EXISTS universities_institution_type_check;

ALTER TABLE public.universities
  ADD CONSTRAINT universities_institution_type_check
    CHECK (institution_type IN (
      'university',
      'polytechnic',
      'college_of_education',
      'college_of_health_technology',
      'other'
    ));

ALTER TABLE public.universities
  DROP CONSTRAINT IF EXISTS universities_name_key;

ALTER TABLE public.universities
  ADD CONSTRAINT universities_name_campus_name_key UNIQUE (name, campus_name);

CREATE TABLE IF NOT EXISTS public.profile_education (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  department TEXT NOT NULL CHECK (length(btrim(department)) BETWEEN 2 AND 100),
  faculty TEXT NOT NULL CHECK (length(btrim(faculty)) BETWEEN 2 AND 100),
  course_programme TEXT NOT NULL CHECK (length(btrim(course_programme)) BETWEEN 2 AND 120),
  study_level TEXT NOT NULL CHECK (length(btrim(study_level)) BETWEEN 2 AND 60),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profile_education ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own education details" ON public.profile_education
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "Users manage own education details" ON public.profile_education
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "Users update own education details" ON public.profile_education
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

ALTER TABLE public.withdrawal_requests
  ADD COLUMN IF NOT EXISTS account_number_ciphertext TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawal_requests_seller_idempotency
  ON public.withdrawal_requests(seller_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_payment_kind_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_payment_kind_check
    CHECK (payment_kind IN ('order', 'subscription', 'wallet_topup'));

ALTER TABLE public.ledger_accounts
  DROP CONSTRAINT IF EXISTS ledger_accounts_account_type_check;

ALTER TABLE public.ledger_accounts
  ADD CONSTRAINT ledger_accounts_account_type_check
    CHECK (account_type IN (
      'buyer_clearing',
      'wallet_clearing',
      'user_wallet',
      'platform_revenue',
      'seller_pending',
      'seller_available',
      'seller_withdrawn'
    ));

DROP POLICY IF EXISTS "Sellers view own ledger accounts" ON public.ledger_accounts;
CREATE POLICY "Users view own ledger accounts" ON public.ledger_accounts
  FOR SELECT
  USING (auth.uid() = owner_id OR public.is_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.request_withdrawal_atomic(
  p_seller_id UUID,
  p_amount_kobo BIGINT,
  p_bank_name TEXT,
  p_account_number_masked TEXT,
  p_account_name TEXT,
  p_account_number_ciphertext TEXT,
  p_idempotency_key UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_available_kobo BIGINT;
  v_reserved_kobo BIGINT;
  v_withdrawal_id UUID;
  v_existing public.withdrawal_requests%ROWTYPE;
BEGIN
  IF p_amount_kobo <= 0
     OR p_bank_name IS NULL OR btrim(p_bank_name) = ''
     OR p_account_name IS NULL OR btrim(p_account_name) = ''
     OR p_account_number_masked IS NULL
     OR p_account_number_ciphertext IS NULL
     OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Invalid withdrawal details.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_seller_id::TEXT, 0));

  SELECT *
  INTO v_existing
  FROM public.withdrawal_requests
  WHERE seller_id = p_seller_id
    AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing.id;
  END IF;

  SELECT available_kobo
  INTO v_available_kobo
  FROM public.get_seller_balances(p_seller_id, 'NGN');

  SELECT COALESCE(SUM(amount_kobo), 0)
  INTO v_reserved_kobo
  FROM public.withdrawal_requests
  WHERE seller_id = p_seller_id
    AND status IN ('pending', 'approved');

  IF p_amount_kobo > v_available_kobo - v_reserved_kobo THEN
    RAISE EXCEPTION 'Requested withdrawal exceeds available unreserved balance.';
  END IF;

  INSERT INTO public.withdrawal_requests (
    seller_id,
    amount_kobo,
    bank_name,
    account_number_masked,
    account_name,
    account_number_ciphertext,
    idempotency_key,
    status
  )
  VALUES (
    p_seller_id,
    p_amount_kobo,
    btrim(p_bank_name),
    p_account_number_masked,
    btrim(p_account_name),
    p_account_number_ciphertext,
    p_idempotency_key,
    'pending'
  )
  RETURNING id INTO v_withdrawal_id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_seller_id,
    'withdrawal.requested',
    'withdrawal_request',
    v_withdrawal_id,
    jsonb_build_object('amount_kobo', p_amount_kobo, 'bank_name', btrim(p_bank_name))
  );

  RETURN v_withdrawal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_withdrawal_request(
  p_withdrawal_id UUID,
  p_admin_id UUID,
  p_decision TEXT,
  p_admin_note TEXT,
  p_payout_reference TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.withdrawal_requests%ROWTYPE;
  v_available_id UUID;
  v_withdrawn_id UUID;
  v_status TEXT;
BEGIN
  IF NOT public.is_admin(p_admin_id) THEN
    RAISE EXCEPTION 'Administrator access required.';
  END IF;

  SELECT *
  INTO v_request
  FROM public.withdrawal_requests
  WHERE id = p_withdrawal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Withdrawal request not found.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_request.seller_id::TEXT, 0));

  IF p_decision = 'approved' AND v_request.status = 'pending' THEN
    v_status := 'approved';
  ELSIF p_decision = 'rejected' AND v_request.status IN ('pending', 'approved') THEN
    v_status := 'rejected';
  ELSIF p_decision = 'simulated_paid'
        AND v_request.status IN ('pending', 'approved')
        AND p_payout_reference IS NOT NULL
        AND p_payout_reference LIKE 'SIM-PAYOUT-%' THEN
    SELECT id INTO v_available_id
    FROM public.ledger_accounts
    WHERE owner_id = v_request.seller_id
      AND account_type = 'seller_available'
      AND currency = 'NGN';

    SELECT id INTO v_withdrawn_id
    FROM public.ledger_accounts
    WHERE owner_id = v_request.seller_id
      AND account_type = 'seller_withdrawn'
      AND currency = 'NGN';

    IF v_available_id IS NULL OR v_withdrawn_id IS NULL
       OR public.get_account_balance_kobo(v_available_id) < v_request.amount_kobo THEN
      RAISE EXCEPTION 'Reserved withdrawal funds are no longer available.';
    END IF;

    INSERT INTO public.ledger_entries (
      transaction_group_id,
      debit_account_id,
      credit_account_id,
      amount_kobo,
      currency,
      reference_type,
      reference_id,
      description,
      idempotency_key,
      created_by
    )
    VALUES (
      gen_random_uuid(),
      v_available_id,
      v_withdrawn_id,
      v_request.amount_kobo,
      'NGN',
      'withdrawal_simulated_payout',
      v_request.id,
      format('Simulated payout recorded for withdrawal %s', v_request.id),
      format('withdrawal_payout:%s', v_request.id),
      p_admin_id
    );

    INSERT INTO public.payout_records (
      withdrawal_request_id,
      seller_id,
      amount_kobo,
      currency,
      provider,
      payout_reference,
      status,
      is_simulated,
      notice,
      processed_by
    )
    VALUES (
      v_request.id,
      v_request.seller_id,
      v_request.amount_kobo,
      'NGN',
      'simulated',
      p_payout_reference,
      'simulated_completed',
      true,
      'SIMULATED — NOT A REAL BANK TRANSFER',
      p_admin_id
    );

    v_status := 'simulated_paid';
  ELSE
    RAISE EXCEPTION 'Invalid withdrawal state transition.';
  END IF;

  UPDATE public.withdrawal_requests
  SET status = v_status,
      admin_note = NULLIF(btrim(COALESCE(p_admin_note, '')), ''),
      reviewed_by = p_admin_id,
      reviewed_at = now(),
      updated_at = now()
  WHERE id = v_request.id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_admin_id,
    format('withdrawal.%s', v_status),
    'withdrawal_request',
    v_request.id,
    jsonb_build_object(
      'seller_id', v_request.seller_id,
      'amount_kobo', v_request.amount_kobo,
      'payout_reference', CASE WHEN v_status = 'simulated_paid' THEN p_payout_reference ELSE NULL END,
      'is_simulated', v_status = 'simulated_paid'
    )
  );

  RETURN v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.request_withdrawal_atomic(UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdrawal_atomic(UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, UUID)
  TO service_role;

REVOKE ALL ON FUNCTION public.review_withdrawal_request(UUID, UUID, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_withdrawal_request(UUID, UUID, TEXT, TEXT, TEXT)
  TO service_role;
