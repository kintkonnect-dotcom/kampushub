-- KAMPUSHUB Migration 0004: Group Discussions, File/Document Sharing & Group Call Debates

-- 1. Extend conversations for group discussions & admin-managed membership
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_group BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS topic_type TEXT NOT NULL DEFAULT 'general'
    CHECK (topic_type IN ('product', 'service', 'property', 'dispute', 'campus_activity', 'general'));

ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS participant_role TEXT NOT NULL DEFAULT 'member'
    CHECK (participant_role IN ('group_admin', 'member')),
  ADD COLUMN IF NOT EXISTS added_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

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
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = conversation_id AND cp.user_id = auth.uid()
    )
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Conversation participants start calls" ON public.call_sessions
  FOR INSERT WITH CHECK (
    auth.uid() = started_by
    AND EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = conversation_id AND cp.user_id = auth.uid()
    )
  );

CREATE POLICY "Call starter or group admin ends call" ON public.call_sessions
  FOR UPDATE USING (
    auth.uid() = started_by
    OR public.is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = conversation_id
        AND cp.user_id = auth.uid()
        AND cp.participant_role = 'group_admin'
    )
  );

CREATE POLICY "Conversation participants view call members" ON public.call_participants
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.call_sessions cs
      JOIN public.conversation_participants cp ON cp.conversation_id = cs.conversation_id
      WHERE cs.id = call_id AND cp.user_id = auth.uid()
    )
  );

CREATE POLICY "Participants join own call record" ON public.call_participants
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Participants update own call record" ON public.call_participants
  FOR UPDATE USING (auth.uid() = user_id);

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
      FOR SELECT USING (
        bucket_id = 'chat-attachments'
        AND EXISTS (
          SELECT 1 FROM public.conversation_participants cp
          WHERE cp.conversation_id::text = (storage.foldername(name))[1]
            AND cp.user_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Conversation members upload attachments'
  ) THEN
    CREATE POLICY "Conversation members upload attachments" ON storage.objects
      FOR INSERT WITH CHECK (
        bucket_id = 'chat-attachments'
        AND EXISTS (
          SELECT 1 FROM public.conversation_participants cp
          WHERE cp.conversation_id::text = (storage.foldername(name))[1]
            AND cp.user_id = auth.uid()
        )
      );
  END IF;
END;
$$;
