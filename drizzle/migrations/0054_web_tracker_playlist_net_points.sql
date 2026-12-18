CREATE OR REPLACE FUNCTION public.beta_tracker_playlist_points(p_user_id uuid, p_playlist_ids uuid[])
RETURNS TABLE(playlist_id uuid, points bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  -- Available balance, matching the room page: earned - spent (only while earned streams are active) + curator adjustments, never below zero.
  SELECT requested.playlist_id,
    GREATEST(
      0,
      COALESCE(earned.points, 0)
        - CASE WHEN earned.points IS NULL THEN 0 ELSE COALESCE((
            SELECT sum(COALESCE(s.cost_points, 0)) FROM public.beta_submissions s
            WHERE s.playlist_id = requested.playlist_id AND s.submitter_user_id = p_user_id
          ), 0) END
        + COALESCE((
            SELECT sum(COALESCE(a.delta, 0)) FROM public.beta_point_adjustments a
            WHERE a.playlist_id = requested.playlist_id AND a.user_id = p_user_id
          ), 0)
    )::bigint
  FROM unnest(COALESCE(p_playlist_ids, ARRAY[]::uuid[])) AS requested(playlist_id)
  LEFT JOIN LATERAL (
    SELECT p.points
    FROM public.beta_playlist_earned_points(requested.playlist_id) AS p
    WHERE p.user_id = p_user_id
  ) AS earned ON true;
$function$;

REVOKE EXECUTE ON FUNCTION public.beta_tracker_playlist_points(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.beta_tracker_playlist_points(uuid, uuid[]) TO service_role;