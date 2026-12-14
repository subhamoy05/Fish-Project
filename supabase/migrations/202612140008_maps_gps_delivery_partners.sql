-- Migration: 202612140008_maps_gps_delivery_partners.sql
-- Non-destructive migration adding map boundaries, customer GPS coordinates,
-- delivery partners, delivery assignments, and order delivery tracking fields.

-- 1. Extend delivery_zones (or service_areas) with boundary_geometry & coverage_mode
ALTER TABLE IF EXISTS public.service_areas
  ADD COLUMN IF NOT EXISTS boundary_geometry jsonb,
  ADD COLUMN IF NOT EXISTS coverage_mode text NOT NULL DEFAULT 'localities';

-- 2. Extend customer_addresses with map coordinates & delivery zone references
ALTER TABLE IF EXISTS public.customer_addresses
  ADD COLUMN IF NOT EXISTS delivery_zone_id text,
  ADD COLUMN IF NOT EXISTS locality_id text,
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision,
  ADD COLUMN IF NOT EXISTS gps_accuracy double precision,
  ADD COLUMN IF NOT EXISTS address_label text NOT NULL DEFAULT 'Home',
  ADD COLUMN IF NOT EXISTS location_confirmed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_addresses_lat_range'
  ) THEN
    ALTER TABLE public.customer_addresses
      ADD CONSTRAINT customer_addresses_lat_range
      CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_addresses_lng_range'
  ) THEN
    ALTER TABLE public.customer_addresses
      ADD CONSTRAINT customer_addresses_lng_range
      CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180));
  END IF;
END $$;

-- 3. Create delivery_partners table
CREATE TABLE IF NOT EXISTS public.delivery_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  phone text NOT NULL,
  assigned_zone_ids text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_delivery_partners_user_id ON public.delivery_partners(user_id);
CREATE INDEX IF NOT EXISTS idx_delivery_partners_active ON public.delivery_partners(is_active);

-- 4. Create delivery_assignments table
CREATE TABLE IF NOT EXISTS public.delivery_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id text NOT NULL,
  delivery_partner_id uuid NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'Assigned',
  assigned_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  delivered_at timestamptz,
  failure_reason text,
  delivery_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE IF EXISTS public.delivery_assignments
  ADD COLUMN IF NOT EXISTS delivery_partner_id uuid REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'Assigned',
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS delivery_notes text;

CREATE INDEX IF NOT EXISTS idx_delivery_assignments_order_id ON public.delivery_assignments(order_id);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_partner_id ON public.delivery_assignments(delivery_partner_id);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_status ON public.delivery_assignments(status);

-- 5. Extend orders table with immutable delivery snapshot & assignment fields
ALTER TABLE IF EXISTS public.orders
  ADD COLUMN IF NOT EXISTS delivery_zone_id text,
  ADD COLUMN IF NOT EXISTS delivery_address_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS delivery_latitude double precision,
  ADD COLUMN IF NOT EXISTS delivery_longitude double precision,
  ADD COLUMN IF NOT EXISTS delivery_pincode text,
  ADD COLUMN IF NOT EXISTS delivery_date date,
  ADD COLUMN IF NOT EXISTS delivery_partner_id uuid REFERENCES public.delivery_partners(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delivery_status text NOT NULL DEFAULT 'Pending';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_delivery_lat_range'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_delivery_lat_range
      CHECK (delivery_latitude IS NULL OR (delivery_latitude >= -90 AND delivery_latitude <= 90));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_delivery_lng_range'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_delivery_lng_range
      CHECK (delivery_longitude IS NULL OR (delivery_longitude >= -180 AND delivery_longitude <= 180));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_delivery_partner_id ON public.orders(delivery_partner_id);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_status ON public.orders(delivery_status);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_date ON public.orders(delivery_date);

-- 6. Row Level Security for delivery_partners and delivery_assignments
ALTER TABLE public.delivery_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_assignments ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE policyname = 'delivery_partners_self_read' AND tablename = 'delivery_partners'
  ) THEN
    CREATE POLICY delivery_partners_self_read ON public.delivery_partners
      FOR SELECT
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE policyname = 'delivery_assignments_partner_read' AND tablename = 'delivery_assignments'
  ) THEN
    CREATE POLICY delivery_assignments_partner_read ON public.delivery_assignments
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.delivery_partners dp
          WHERE dp.id = delivery_assignments.delivery_partner_id
            AND dp.user_id = auth.uid()
            AND dp.is_active = true
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE policyname = 'delivery_assignments_partner_update' AND tablename = 'delivery_assignments'
  ) THEN
    CREATE POLICY delivery_assignments_partner_update ON public.delivery_assignments
      FOR UPDATE
      USING (
        EXISTS (
          SELECT 1 FROM public.delivery_partners dp
          WHERE dp.id = delivery_assignments.delivery_partner_id
            AND dp.user_id = auth.uid()
            AND dp.is_active = true
        )
      );
  END IF;
END $$;
