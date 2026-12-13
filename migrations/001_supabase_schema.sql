-- Medical Reminder — Firebase Edition (v2.0.0)
-- Medical Reminder: Supabase PostgreSQL Schema & Row Level Security Migration
-- Run this SQL in Supabase SQL Editor if deploying independently with Supabase Auth & Storage.

-- Enable UUID extension if needed
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. STORES TABLE
CREATE TABLE IF NOT EXISTS public.stores (
  id BIGSERIAL PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) >= 2),
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT stores_owner_unique UNIQUE (owner_id)
);

-- 2. STORE SETTINGS TABLE
CREATE TABLE IF NOT EXISTS public.store_settings (
  id BIGSERIAL PRIMARY KEY,
  store_id BIGINT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  reminder_lead_days INTEGER NOT NULL DEFAULT 5 CHECK (reminder_lead_days BETWEEN 1 AND 30),
  expiring_soon_days INTEGER NOT NULL DEFAULT 30 CHECK (expiring_soon_days BETWEEN 7 AND 90),
  expiring_days INTEGER NOT NULL DEFAULT 60 CHECK (expiring_days BETWEEN 15 AND 180),
  whatsapp_refill_template TEXT NOT NULL DEFAULT 'Hello {customer_name}, this is a friendly reminder from {store_name}. Your refill for {medicine_name} is due around {refill_date}. Reply to let us know if you would like us to keep it ready for pickup.',
  whatsapp_order_ready_template TEXT NOT NULL DEFAULT 'Hello {customer_name}, your order at {store_name} is now ready for pickup. Please visit us at your convenience or reply if you need assistance.',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT store_settings_store_unique UNIQUE (store_id)
);

-- 3. CUSTOMERS TABLE
CREATE TABLE IF NOT EXISTS public.customers (
  id BIGSERIAL PRIMARY KEY,
  store_id BIGINT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL DEFAULT '',
  reminder_consent BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS customers_store_id_idx ON public.customers(store_id);
CREATE INDEX IF NOT EXISTS customers_store_phone_idx ON public.customers(store_id, phone);

-- 4. PURCHASES TABLE
CREATE TABLE IF NOT EXISTS public.purchases (
  id BIGSERIAL PRIMARY KEY,
  store_id BIGINT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  customer_id BIGINT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  purchase_date DATE NOT NULL,
  days_of_supply INTEGER NOT NULL CHECK (days_of_supply > 0),
  refill_date DATE GENERATED ALWAYS AS (purchase_date + days_of_supply) STORED,
  reminder_status TEXT NOT NULL DEFAULT 'due' CHECK (reminder_status IN ('due', 'reminded', 'purchased')),
  reminded_at TIMESTAMPTZ,
  purchased_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS purchases_store_id_idx ON public.purchases(store_id);
CREATE INDEX IF NOT EXISTS purchases_store_refill_idx ON public.purchases(store_id, refill_date);
CREATE INDEX IF NOT EXISTS purchases_customer_idx ON public.purchases(customer_id);

-- 5. MEDICINES TABLE
CREATE TABLE IF NOT EXISTS public.medicines (
  id BIGSERIAL PRIMARY KEY,
  store_id BIGINT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  barcode TEXT NOT NULL DEFAULT '',
  min_stock_qty INTEGER NOT NULL DEFAULT 10 CHECK (min_stock_qty >= 0),
  unit_price NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS medicines_store_id_idx ON public.medicines(store_id);
CREATE INDEX IF NOT EXISTS medicines_store_barcode_idx ON public.medicines(store_id, barcode);

-- 6. BATCHES TABLE
CREATE TABLE IF NOT EXISTS public.batches (
  id BIGSERIAL PRIMARY KEY,
  store_id BIGINT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  medicine_id BIGINT NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  batch_number TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  expiry_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'return_to_distributor', 'returned', 'discarded')),
  return_reason TEXT NOT NULL DEFAULT '',
  returned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS batches_store_id_idx ON public.batches(store_id);
CREATE INDEX IF NOT EXISTS batches_medicine_id_idx ON public.batches(medicine_id);
CREATE INDEX IF NOT EXISTS batches_store_expiry_idx ON public.batches(store_id, expiry_date);

-- 7. ORDERS TABLE
CREATE TABLE IF NOT EXISTS public.orders (
  id BIGSERIAL PRIMARY KEY,
  store_id BIGINT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  customer_id BIGINT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'ready', 'delivered', 'cancelled')),
  prescription_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS orders_store_id_idx ON public.orders(store_id);
CREATE INDEX IF NOT EXISTS orders_customer_id_idx ON public.orders(customer_id);
CREATE INDEX IF NOT EXISTS orders_store_status_idx ON public.orders(store_id, status);

-- UPDATED_AT TRIGGER HELPER
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER stores_updated_at BEFORE UPDATE ON public.stores FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER store_settings_updated_at BEFORE UPDATE ON public.store_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER customers_updated_at BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER purchases_updated_at BEFORE UPDATE ON public.purchases FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER medicines_updated_at BEFORE UPDATE ON public.medicines FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER batches_updated_at BEFORE UPDATE ON public.batches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ROW LEVEL SECURITY (RLS)
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- Store ownership helper
CREATE OR REPLACE FUNCTION public.is_store_owner(target_store_id BIGINT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = target_store_id AND s.owner_id = auth.uid()
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE POLICY "stores_owner_all" ON public.stores
  FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE POLICY "store_settings_owner_all" ON public.store_settings
  FOR ALL USING (public.is_store_owner(store_id)) WITH CHECK (public.is_store_owner(store_id));

CREATE POLICY "customers_owner_all" ON public.customers
  FOR ALL USING (public.is_store_owner(store_id)) WITH CHECK (public.is_store_owner(store_id));

CREATE POLICY "purchases_owner_all" ON public.purchases
  FOR ALL USING (public.is_store_owner(store_id)) WITH CHECK (public.is_store_owner(store_id));

CREATE POLICY "medicines_owner_all" ON public.medicines
  FOR ALL USING (public.is_store_owner(store_id)) WITH CHECK (public.is_store_owner(store_id));

CREATE POLICY "batches_owner_all" ON public.batches
  FOR ALL USING (public.is_store_owner(store_id)) WITH CHECK (public.is_store_owner(store_id));

CREATE POLICY "orders_owner_all" ON public.orders
  FOR ALL USING (public.is_store_owner(store_id)) WITH CHECK (public.is_store_owner(store_id));

-- PRIVATE PRESCRIPTION STORAGE BUCKET (Supabase Storage)
INSERT INTO storage.buckets (id, name, public)
VALUES ('prescriptions', 'prescriptions', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "prescriptions_store_owner_read" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'prescriptions'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] IN (
      SELECT id::text FROM public.stores WHERE owner_id = auth.uid()
    )
  );

CREATE POLICY "prescriptions_store_owner_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'prescriptions'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] IN (
      SELECT id::text FROM public.stores WHERE owner_id = auth.uid()
    )
  );
