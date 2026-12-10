-- KAMPUSHUB Migration 0004: Group Discussions, File/Document Sharing & Group Call Debates

-- 1. Extend conversations for group discussions & admin-managed membership
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_group BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS topic_type TEXT NOT NULL DEFAULT 'general'
    CHECK (topic_type IN ('product', 'service', 'property', 'dispute', 'campus_activity', 'general'));

ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS participant_role TEXT NOT NULL DEFAULT 'member'
    CHECK (participant_role IN ('group_admin', 'member')),
  ADD COLUMN IF NOT EXISTS added_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION private.is_conversation_group_admin(p_conversation_id UUID)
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
      AND cp.participant_role = 'group_admin'
  );
$$;

REVOKE ALL ON FUNCTION private.is_conversation_group_admin(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_conversation_group_admin(UUID) TO authenticated, service_role;

-- Tighten conversation creation and participant insertion now that conversations.created_by exists
DROP POLICY IF EXISTS "Authenticated create conversations" ON public.conversations;
CREATE POLICY "Authenticated create conversations" ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (created_by IS NULL OR created_by = (SELECT auth.uid()));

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
  );

-- 2. Extend messages for shared files/documents and group call events
ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_message_type_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_message_type_check
    CHECK (message_type IN ('text', 'offer', 'system', 'file', 'call'));

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS attachment_path TEXT,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_mime TEXT,
  ADD COLUMN IF NOT EXISTS attachment_size_bytes BIGINT;

-- 3. Group call sessions for product / activity debates
CREATE TABLE IF NOT EXISTS public.call_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  started_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  call_mode TEXT NOT NULL DEFAULT 'audio_video' CHECK (call_mode IN ('audio', 'audio_video')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.call_participants (
  call_id UUID NOT NULL REFERENCES public.call_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at TIMESTAMPTZ,
  PRIMARY KEY (call_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_call_sessions_conv_status
  ON public.call_sessions(conversation_id, status, started_at DESC);

ALTER TABLE public.call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_participants ENABLE ROW LEVEL SECURITY;

-- Only participants of the parent conversation can view or interact with call sessions
CREATE POLICY "Conversation participants view calls" ON public.call_sessions
  FOR SELECT
  TO authenticated
  USING (
    private.is_conversation_participant(call_sessions.conversation_id)
    OR public.is_admin((SELECT auth.uid()))
  );

CREATE POLICY "Conversation participants start calls" ON public.call_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = started_by
    AND private.is_conversation_participant(call_sessions.conversation_id)
  );

CREATE POLICY "Call starter or group admin ends call" ON public.call_sessions
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = started_by
    OR public.is_admin((SELECT auth.uid()))
    OR private.is_conversation_group_admin(call_sessions.conversation_id)
  )
  WITH CHECK (
    (SELECT auth.uid()) = started_by
    OR public.is_admin((SELECT auth.uid()))
    OR private.is_conversation_group_admin(call_sessions.conversation_id)
  );

CREATE POLICY "Conversation participants view call members" ON public.call_participants
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.call_sessions cs
      WHERE cs.id = call_participants.call_id
        AND (
          private.is_conversation_participant(cs.conversation_id)
          OR public.is_admin((SELECT auth.uid()))
        )
    )
  );

CREATE POLICY "Participants join own call record" ON public.call_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.call_sessions cs
      WHERE cs.id = call_participants.call_id
        AND private.is_conversation_participant(cs.conversation_id)
    )
  );

CREATE POLICY "Participants update own call record" ON public.call_participants
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 4. Private storage bucket for group/chat file & document sharing (10 MB max)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-attachments',
  'chat-attachments',
  false,
  10485760,
  ARRAY[
    'application/pdf',
    'text/plain',
    'text/csv',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Conversation members read attachments'
  ) THEN
    CREATE POLICY "Conversation members read attachments" ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'chat-attachments'
        AND EXISTS (
          SELECT 1 FROM public.conversation_participants cp
          WHERE cp.conversation_id::text = (storage.foldername(name))[1]
            AND cp.user_id = (SELECT auth.uid())
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Conversation members upload attachments'
  ) THEN
    CREATE POLICY "Conversation members upload attachments" ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'chat-attachments'
        AND EXISTS (
          SELECT 1 FROM public.conversation_participants cp
          WHERE cp.conversation_id::text = (storage.foldername(name))[1]
            AND cp.user_id = (SELECT auth.uid())
        )
      );
  END IF;
END;
$$;
