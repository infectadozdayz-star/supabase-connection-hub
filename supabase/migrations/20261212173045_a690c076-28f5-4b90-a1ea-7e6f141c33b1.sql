REVOKE ALL ON FUNCTION public.guard_player_nick() FROM anon,authenticated;
REVOKE ALL ON FUNCTION public.handle_new_player() FROM PUBLIC,anon,authenticated;
COMMENT ON FUNCTION public.is_player_nick_available(text) IS 'Intentionally callable by anon/authenticated: returns only nick availability, no profile identifiers or private data. Atomic enforcement remains in non-callable write triggers.';