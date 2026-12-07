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
          AND existing->>'playlistSpotifyId' = candidate->>'playlistSpotifyId'
      )
  ), '[]'::jsonb)
  WHERE r.owner_id = _owner_id AND r.rotation_day = _day
  RETURNING picks INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.save_spotify_helper_rotation(uuid,date,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_spotify_helper_rotation(uuid,date,jsonb) TO service_role;