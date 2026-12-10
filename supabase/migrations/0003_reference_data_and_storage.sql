-- KAMPUSHUB Baseline Reference Data & Storage Bucket

INSERT INTO public.platform_settings (id, commission_bps, buyer_surcharge_enabled, earnings_release_rule)
VALUES (1, 300, false, 'on_delivery_pin')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.subscription_plans (id, name, description, price_kobo, duration_days, features, is_active, sort_order)
VALUES
  (
    'free',
    'Free',
    'Basic campus marketplace participation for students and staff.',
    0,
    30,
    '["Up to 5 active listings", "Private messaging & price negotiation", "Standard campus search placement"]'::jsonb,
    true,
    1
  ),
  (
    'seller_pro',
    'Seller Pro',
    'Expanded tools for active student sellers (proposed MVP demo price).',
    250000,
    30,
    '["Unlimited product listings", "Priority search placement", "Detailed sales analytics", "AI listing description assistant"]'::jsonb,
    true,
    2
  ),
  (
    'business_pro',
    'Business Pro',
    'Business tools for campus service providers and accommodation agents (proposed MVP demo price).',
    500000,
    30,
    '["Unlimited services & property listings", "Featured campus storefront badge", "Inspection & booking management suite", "Priority analytics & export"]'::jsonb,
    true,
    3
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price_kobo = EXCLUDED.price_kobo,
  features = EXCLUDED.features;

INSERT INTO public.universities (name, short_name, city, state, email_domain)
VALUES
  ('University of Lagos', 'UNILAG', 'Akoka', 'Lagos', 'unilag.edu.ng'),
  ('Obafemi Awolowo University', 'OAU', 'Ile-Ife', 'Osun', 'oauife.edu.ng'),
  ('University of Ibadan', 'UI', 'Ibadan', 'Oyo', 'ui.edu.ng'),
  ('Ahmadu Bello University', 'ABU', 'Zaria', 'Kaduna', 'abu.edu.ng'),
  ('University of Nigeria, Nsukka', 'UNN', 'Nsukka', 'Enugu', 'unn.edu.ng'),
  ('Federal University of Technology, Akure', 'FUTA', 'Akure', 'Ondo', 'futa.edu.ng'),
  ('University of Benin', 'UNIBEN', 'Benin City', 'Edo', 'uniben.edu'),
  ('Covenant University', 'CU', 'Ota', 'Ogun', 'covenantuniversity.edu.ng')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.categories (name, slug, kind, icon)
VALUES
  ('Electronics & Gadgets', 'electronics', 'product', 'Laptop'),
  ('Textbooks & Study Materials', 'textbooks', 'product', 'BookOpen'),
  ('Hostel & Room Essentials', 'hostel-essentials', 'product', 'BedDouble'),
  ('Fashion & Accessories', 'fashion', 'product', 'Shirt'),
  ('Phones & Accessories', 'phones', 'product', 'Smartphone'),
  ('Food & Provisions', 'provisions', 'product', 'Utensils'),
  ('Sports & Fitness', 'sports', 'product', 'Dumbbell'),
  ('Graphic Design', 'graphic-design', 'service', 'Palette'),
  ('Photography & Media', 'photography', 'service', 'Camera'),
  ('Programming & Tech', 'programming', 'service', 'Code'),
  ('Academic Tutoring', 'tutoring', 'service', 'GraduationCap'),
  ('Hair Styling & Grooming', 'hair-styling', 'service', 'Scissors'),
  ('Laundry & Ironing', 'laundry', 'service', 'Sparkles'),
  ('Gadget & Laptop Repairs', 'repairs', 'service', 'Wrench'),
  ('Event & DJ Services', 'event-services', 'service', 'Music')
ON CONFLICT (slug) DO NOTHING;

-- Storage bucket for listing images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'listing-images',
  'listing-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read listing images'
  ) THEN
    CREATE POLICY "Public read listing images" ON storage.objects
      FOR SELECT USING (bucket_id = 'listing-images');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated upload listing images'
  ) THEN
    CREATE POLICY "Authenticated upload listing images" ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'listing-images'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Owners delete own listing images'
  ) THEN
    CREATE POLICY "Owners delete own listing images" ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'listing-images'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
      );
  END IF;
END;
$$;
