CREATE TABLE public.spotify_helper_daily_rotations (
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 rotation_day date NOT NULL,
 picks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(picks) = 'array'),
 PRIMARY KEY (owner_id, rotation_day)
);
GRANT ALL ON public.spotify_helper_daily_rotations TO service_role;
ALTER TABLE public.spotify_helper_daily_rotations ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.spotify_helper_artist_settings (
 owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 artist_id text NOT NULL CHECK (artist_id ~ '^[A-Za-z0-9]{22}$')
);
GRANT ALL ON public.spotify_helper_artist_settings TO service_role;
ALTER TABLE public.spotify_helper_artist_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.spotify_helper_artist_settings(owner_id, artist_id) VALUES ('c132fc51-ffd5-4362-a284-9ea94cd2a497', '1UajYLxDGr4g3N9EIJJtvJ');
CREATE FUNCTION public.save_spotify_helper_rotation(_owner_id uuid, _day date, _picks jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result jsonb;
BEGIN
 INSERT INTO public.spotify_helper_daily_rotations(owner_id, rotation_day, picks) VALUES (_owner_id, _day, _picks) ON CONFLICT DO NOTHING;
 SELECT picks INTO result FROM public.spotify_helper_daily_rotations WHERE owner_id = _owner_id AND rotation_day = _day;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.save_spotify_helper_rotation(uuid,date,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_spotify_helper_rotation(uuid,date,jsonb) TO service_role;
CREATE FUNCTION public.confirm_spotify_helper_rotation(_owner_id uuid, _ids uuid[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.spotify_helper_daily_rotations r, jsonb_array_elements(r.picks) p WHERE r.owner_id = _owner_id AND (p->>'id')::uuid = ANY(_ids) AND NOT coalesce((p->>'confirmed')::boolean,false);
 UPDATE public.spotify_helper_daily_rotations r SET picks = (SELECT jsonb_agg(CASE WHEN (p->>'id')::uuid = ANY(_ids) THEN p || '{"confirmed":true}'::jsonb ELSE p END) FROM jsonb_array_elements(r.picks) p) WHERE r.owner_id = _owner_id AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.picks) p WHERE (p->>'id')::uuid = ANY(_ids) AND NOT coalesce((p->>'confirmed')::boolean,false));
 RETURN n;
END; $$;
REVOKE ALL ON FUNCTION public.confirm_spotify_helper_rotation(uuid,uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_spotify_helper_rotation(uuid,uuid[]) TO service_role;