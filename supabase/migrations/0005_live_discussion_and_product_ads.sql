-- KAMPUSHUB Migration 0005: Live Group Discussions, Product Ad Cards & Realtime Publication

-- 1. Support public live campus discussion rooms where members can advertise products
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_public_room BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS university_id UUID REFERENCES public.universities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_public_rooms
  ON public.conversations(is_group, is_public_room, last_message_at DESC);

-- 2. Extend messages to support live product advertisement cards ('product_ad')
ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_message_type_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_message_type_check
    CHECK (message_type IN ('text', 'offer', 'system', 'file', 'call', 'product_ad'));

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS promoted_product_id UUID REFERENCES public.products(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_messages_promoted_product
  ON public.messages(promoted_product_id)
  WHERE promoted_product_id IS NOT NULL;

-- Helper for checking whether a conversation is a public group discussion room
CREATE OR REPLACE FUNCTION private.is_public_group_room(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND c.is_group = true
      AND c.is_public_room = true
  );
$$;

REVOKE ALL ON FUNCTION private.is_public_group_room(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_public_group_room(UUID) TO authenticated, service_role;

-- 3. Update RLS policies so authenticated users can discover, preview, join, and post in public group rooms
DROP POLICY IF EXISTS "Participants view conversations" ON public.conversations;
CREATE POLICY "Participants view conversations" ON public.conversations
  FOR SELECT
  TO authenticated
  USING (
    private.is_conversation_participant(conversations.id)
    OR (is_group = true AND is_public_room = true)
  );

DROP POLICY IF EXISTS "Participants view membership" ON public.conversation_participants;
CREATE POLICY "Participants view membership" ON public.conversation_participants
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR private.is_conversation_participant(conversation_participants.conversation_id)
    OR private.is_public_group_room(conversation_participants.conversation_id)
  );

DROP POLICY IF EXISTS "Authenticated add participants" ON public.conversation_participants;
CREATE POLICY "Authenticated add participants" ON public.conversation_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_participants.conversation_id
        AND c.created_by = (SELECT auth.uid())
    )
    OR private.is_conversation_group_admin(conversation_participants.conversation_id)
    OR (
      user_id = (SELECT auth.uid())
      AND participant_role = 'member'
      AND private.is_public_group_room(conversation_participants.conversation_id)
    )
  );

DROP POLICY IF EXISTS "Participants read messages" ON public.messages;
CREATE POLICY "Participants read messages" ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    private.is_conversation_participant(messages.conversation_id)
    OR private.is_public_group_room(messages.conversation_id)
  );

-- 4. Enable Supabase Realtime for live chat, group discussions, offers, and call sessions
DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['messages', 'conversations', 'offers', 'call_sessions'] LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;

-- 5. Seed starter public campus live discussion & product advertising rooms
INSERT INTO public.conversations (id, listing_type, subject, is_group, is_public_room, topic_type, description)
VALUES
  (
    '10000000-0000-4000-8000-000000000001',
    'general',
    'Campus Market Live — Product Showcase & Deals',
    true,
    true,
    'product',
    'Live campus marketplace lounge. Advertise your products, drop flash deals, and connect with student buyers in real time.'
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    'general',
    'Tech, Laptops & Study Gear Lounge',
    true,
    true,
    'product',
    'Discuss laptops, phones, textbooks, and accessories. Sellers can spotlight verified tech listings here.'
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    'general',
    'Hostels, Services & Campus Life',
    true,
    true,
    'campus_activity',
    'Live discussion room for student accommodation openings, campus services, delivery requests, and campus events.'
  )
ON CONFLICT (id) DO NOTHING;
