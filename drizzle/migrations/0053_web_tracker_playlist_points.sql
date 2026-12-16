CREATE OR REPLACE FUNCTION public.beta_tracker_playlist_points(p_user_id uuid, p_playlist_ids uuid[])
RETURNS TABLE(playlist_id uuid, points bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT requested.playlist_id, COALESCE(earned.points, 0)::bigint
  FROM unnest(COALESCE(p_playlist_ids, ARRAY[]::uuid[])) AS requested(playlist_id)
  LEFT JOIN LATERAL (
    SELECT p.points
    FROM public.beta_playlist_earned_points(requested.playlist_id) AS p
    WHERE p.user_id = p_user_id
  ) AS earned ON true;
$function$;

REVOKE EXECUTE ON FUNCTION public.beta_tracker_playlist_points(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.beta_tracker_playlist_points(uuid, uuid[]) TO service_role;