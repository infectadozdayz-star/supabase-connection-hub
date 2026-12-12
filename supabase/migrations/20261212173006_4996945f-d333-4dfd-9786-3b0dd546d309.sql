CREATE INDEX IF NOT EXISTS player_profiles_normalized_nick_idx ON public.player_profiles (lower(trim(game_nick)));
CREATE OR REPLACE FUNCTION public.guard_player_nick() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE normalized text := lower(trim(NEW.game_nick));
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Não é permitido alterar o dono do perfil.' USING ERRCODE='42501'; END IF;
  IF normalized=lower(trim(OLD.game_nick)) THEN RETURN NEW; END IF;
 END IF;
 IF normalized IS NULL OR normalized='' THEN RAISE EXCEPTION 'Informe o nick usado no jogo.' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('infectadoz:nick:' || normalized,0));
 IF EXISTS (SELECT 1 FROM public.player_profiles WHERE lower(trim(game_nick))=normalized AND user_id<>NEW.user_id) THEN
  RAISE EXCEPTION 'Esse nick já está cadastrado. Escolha outro.' USING ERRCODE='23505', CONSTRAINT='player_profiles_nick_unique';
 END IF;
 NEW.game_nick := trim(NEW.game_nick);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_player_nick() FROM PUBLIC;
CREATE TRIGGER trg_guard_player_nick BEFORE INSERT OR UPDATE ON public.player_profiles FOR EACH ROW EXECUTE FUNCTION public.guard_player_nick();
CREATE OR REPLACE FUNCTION public.handle_new_player() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE nick text := trim(coalesce(nullif(trim(NEW.raw_user_meta_data->>'game_nick'),''),split_part(NEW.email,'@',1))); normalized text := lower(trim(nick));
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('infectadoz:nick:' || normalized,0));
 IF EXISTS (SELECT 1 FROM public.player_profiles WHERE lower(trim(game_nick))=normalized AND user_id<>NEW.id) THEN
  RAISE EXCEPTION 'Esse nick já está cadastrado. Escolha outro.' USING ERRCODE='23505', CONSTRAINT='player_profiles_nick_unique';
 END IF;
 INSERT INTO public.player_profiles(user_id,game_nick) VALUES(NEW.id,nick) ON CONFLICT(user_id) DO NOTHING;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.save_player_nick(p_nick text) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE saved text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre novamente para atualizar o perfil.' USING ERRCODE='42501'; END IF;
 UPDATE public.player_profiles SET game_nick=p_nick WHERE user_id=auth.uid() RETURNING game_nick INTO saved;
 IF NOT FOUND THEN INSERT INTO public.player_profiles(user_id,game_nick) VALUES(auth.uid(),p_nick) RETURNING game_nick INTO saved; END IF;
 RETURN saved;
END $$;
REVOKE ALL ON FUNCTION public.save_player_nick(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_player_nick(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.is_player_nick_available(p_nick text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE normalized text:=lower(trim(p_nick));
BEGIN
 IF normalized IS NULL OR normalized='' THEN RETURN false; END IF;
 IF auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.player_profiles WHERE user_id=auth.uid() AND lower(trim(game_nick))=normalized) THEN RETURN true; END IF;
 RETURN NOT EXISTS(SELECT 1 FROM public.player_profiles WHERE lower(trim(game_nick))=normalized);
END $$;
REVOKE ALL ON FUNCTION public.is_player_nick_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_player_nick_available(text) TO anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.player_profiles TO authenticated;
GRANT ALL ON public.player_profiles TO service_role;