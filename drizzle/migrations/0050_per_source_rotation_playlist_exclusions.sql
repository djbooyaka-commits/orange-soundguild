ALTER TABLE public.spotify_helper_rotation_artists
  ADD COLUMN excluded_playlist_ids jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.spotify_helper_rotation_artists
  ADD CONSTRAINT spotify_helper_rotation_artists_exclusions_array
  CHECK (jsonb_typeof(excluded_playlist_ids) = 'array');

CREATE OR REPLACE FUNCTION public.save_spotify_helper_rotation(_owner_id uuid, _day date, _picks jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE result jsonb;
BEGIN
  INSERT INTO public.spotify_helper_daily_rotations(owner_id, rotation_day, picks)
  VALUES (_owner_id, _day, '[]'::jsonb)
  ON CONFLICT DO NOTHING;

  SELECT picks INTO result
  FROM public.spotify_helper_daily_rotations
  WHERE owner_id = _owner_id AND rotation_day = _day
  FOR UPDATE;

  UPDATE public.spotify_helper_daily_rotations r
  SET picks = result || coalesce((
    SELECT jsonb_agg(candidate)
    FROM jsonb_array_elements(_picks) candidate
    WHERE candidate ? 'sourceId'
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(result) existing
        WHERE existing->>'sourceId' = candidate->>'sourceId'
      )
  ), '[]'::jsonb)
  WHERE r.owner_id = _owner_id AND r.rotation_day = _day
  RETURNING picks INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.save_spotify_helper_rotation(uuid,date,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_spotify_helper_rotation(uuid,date,jsonb) TO service_role;

CREATE FUNCTION public.reset_spotify_helper_rotation(_owner_id uuid, _day date, _source_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE result jsonb;
BEGIN
  UPDATE public.spotify_helper_daily_rotations r
  SET picks = coalesce((
    SELECT jsonb_agg(p)
    FROM jsonb_array_elements(r.picks) p
    WHERE coalesce((p->>'confirmed')::boolean, false)
      OR (_source_id IS NOT NULL AND p->>'sourceId' IS DISTINCT FROM _source_id)
  ), '[]'::jsonb)
  WHERE r.owner_id = _owner_id AND r.rotation_day = _day
  RETURNING picks INTO result;

  RETURN coalesce(result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.reset_spotify_helper_rotation(uuid,date,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_spotify_helper_rotation(uuid,date,text) TO service_role;