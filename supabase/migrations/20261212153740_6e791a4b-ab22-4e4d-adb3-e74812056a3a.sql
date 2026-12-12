CREATE TABLE public.player_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  game_nick text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.player_profiles TO authenticated;
GRANT ALL ON public.player_profiles TO service_role;
ALTER TABLE public.player_profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
$$;

CREATE POLICY "own profile read" ON public.player_profiles FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY "own profile insert" ON public.player_profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own profile update" ON public.player_profiles FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  buyer_email text,
  item_sku text NOT NULL,
  item_name text NOT NULL,
  price_cents integer NOT NULL,
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','failed','refunded')),
  fulfillment_status text NOT NULL DEFAULT 'pending' CHECK (fulfillment_status IN ('pending','completed')),
  claim_code text UNIQUE,
  provider_payment_id text UNIQUE,
  delivered_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  delivered_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.purchase_orders TO authenticated;
GRANT UPDATE (fulfillment_status, delivered_at) ON public.purchase_orders TO authenticated;
GRANT ALL ON public.purchase_orders TO service_role;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own orders read" ON public.purchase_orders FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY "admin completes paid" ON public.purchase_orders FOR UPDATE TO authenticated
  USING (public.is_admin() AND payment_status = 'paid' AND fulfillment_status = 'pending')
  WITH CHECK (public.is_admin() AND payment_status = 'paid' AND fulfillment_status = 'completed');

CREATE OR REPLACE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE OR REPLACE FUNCTION public.orders_audit() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.fulfillment_status = 'completed' AND OLD.fulfillment_status <> 'completed' THEN
    NEW.delivered_by = auth.uid();
    NEW.delivered_at = coalesce(NEW.delivered_at, now());
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.player_profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_orders_updated BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_orders_audit BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.orders_audit();

CREATE OR REPLACE FUNCTION public.handle_new_player() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.player_profiles (user_id, game_nick)
  VALUES (NEW.id, coalesce(nullif(NEW.raw_user_meta_data ->> 'game_nick', ''), split_part(NEW.email, '@', 1)))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created_player AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_player();