ALTER TABLE public.beta_room_playlists
  ADD COLUMN pass_slot_utc integer DEFAULT 9960,
  ADD COLUMN pass_utc_offset smallint NOT NULL DEFAULT 8,
  ADD COLUMN pass_last_run_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT beta_room_playlists_pass_slot_chk CHECK (pass_slot_utc IS NULL OR (pass_slot_utc BETWEEN 0 AND 10079 AND pass_slot_utc % 60 = 0)),
  ADD CONSTRAINT beta_room_playlists_pass_offset_chk CHECK (pass_utc_offset BETWEEN -12 AND 14);
ALTER TABLE public.curator_playlists
  ADD COLUMN pass_slot_utc integer DEFAULT 9960,
  ADD COLUMN pass_utc_offset smallint NOT NULL DEFAULT 8,
  ADD COLUMN pass_last_run_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT curator_playlists_pass_slot_chk CHECK (pass_slot_utc IS NULL OR (pass_slot_utc BETWEEN 0 AND 10079 AND pass_slot_utc % 60 = 0)),
  ADD CONSTRAINT curator_playlists_pass_offset_chk CHECK (pass_utc_offset BETWEEN -12 AND 14);
COMMENT ON COLUMN public.beta_room_playlists.pass_slot_utc IS 'Weekly pass check, minutes after Monday 00:00 UTC; NULL = off';
COMMENT ON COLUMN public.curator_playlists.pass_slot_utc IS 'Weekly pass check, minutes after Monday 00:00 UTC; NULL = off';

-- Latest scheduled time at or before p_at. 345600 = Monday 1970-01-05 UTC. Daily rooms check every day at the same hour.
CREATE FUNCTION public.pass_slot_start(p_slot integer, p_period integer, p_at timestamptz)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT to_timestamp(b.base + floor((extract(epoch FROM p_at) - b.base) / b.step) * b.step)
  FROM (SELECT 345600 + p_slot * 60 AS base, CASE WHEN p_period = 1 THEN 86400 ELSE 604800 END AS step) b
$$;

-- A pass lasts at least its period (less a small tolerance) and always ends on a scheduled time.
-- Mirrored by passEndsAt in src/lib/pass-schedule.ts.
CREATE FUNCTION public.pass_ends_at(p_last timestamptz, p_slot integer, p_period integer)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN s.t = x.due THEN s.t
    ELSE s.t + CASE WHEN p_period = 1 THEN interval '24 hours' ELSE interval '168 hours' END END
  FROM (SELECT p_last + make_interval(hours => p_period * 24)
      - CASE WHEN p_period = 1 THEN interval '2 hours' WHEN p_period = 30 THEN interval '60 hours' ELSE interval '24 hours' END AS due) x,
    LATERAL (SELECT public.pass_slot_start(p_slot, p_period, x.due) AS t) s
$$;

CREATE FUNCTION public.team_pass_members(p_kind text, p_id uuid)
RETURNS TABLE(user_id uuid, joined_at timestamptz, points bigint, min_points integer, last_pass_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
BEGIN
  IF p_kind = 'room' THEN
    RETURN QUERY
    WITH earned AS (SELECT e.user_id AS uid, e.points AS n FROM public.beta_playlist_earned_points(p_id) e),
    spent AS (SELECT s.submitter_user_id AS uid, sum(COALESCE(s.cost_points,0))::bigint AS n
      FROM public.beta_submissions s WHERE s.playlist_id = p_id GROUP BY 1),
    adj AS (SELECT a.user_id AS uid, sum(a.delta)::bigint AS n, max(a.created_at) FILTER (WHERE a.delta < 0) AS last
      FROM public.beta_point_adjustments a WHERE a.playlist_id = p_id GROUP BY 1)
    SELECT m.user_id, m.created_at,
      GREATEST(0, COALESCE(e.n,0) - CASE WHEN e.n IS NULL THEN 0 ELSE COALESCE(s.n,0) END + COALESCE(a.n,0))::bigint,
      COALESCE(t.target_min, pl.weekly_min, 600), a.last
    FROM public.beta_room_playlists pl
    JOIN public.beta_room_members m ON m.room_id = pl.room_id
    LEFT JOIN earned e ON e.uid = m.user_id
    LEFT JOIN spent s ON s.uid = m.user_id
    LEFT JOIN adj a ON a.uid = m.user_id
    LEFT JOIN public.beta_playlist_member_targets t ON t.playlist_id = pl.id AND t.user_id = m.user_id
    WHERE pl.id = p_id AND NOT EXISTS (SELECT 1 FROM public.beta_playlist_member_removals r
      WHERE r.playlist_id = pl.id AND r.user_id = m.user_id);
  ELSIF p_kind = 'team' THEN
    RETURN QUERY
    SELECT m.user_id, m.created_at,
      GREATEST(0,
        (SELECT count(*) FROM public.stream_points sp WHERE sp.curator_playlist_id = p_id AND sp.user_id = m.user_id
          AND sp.played_at >= now() - interval '30 days')
        + COALESCE((SELECT sum(a.delta) FROM public.curator_team_point_adjustments a WHERE a.playlist_id = p_id
          AND a.user_id = m.user_id AND a.created_at >= now() - interval '30 days'), 0))::bigint,
      COALESCE(t.target_min, cp.team_weekly_min),
      (SELECT max(a.created_at) FROM public.curator_team_point_adjustments a
        WHERE a.playlist_id = p_id AND a.user_id = m.user_id AND a.delta < 0)
    FROM public.curator_team_members m
    JOIN public.curator_playlists cp ON cp.id = m.playlist_id
    LEFT JOIN public.curator_team_member_targets t ON t.playlist_id = m.playlist_id AND t.user_id = m.user_id
    WHERE m.playlist_id = p_id;
  ELSIF p_kind = 'osg' THEN
    RETURN QUERY
    SELECT p.artist_id, p.created_at,
      GREATEST(0,
        (SELECT count(*) FROM public.stream_points sp JOIN public.curator_playlists cp ON cp.id = sp.curator_playlist_id
          WHERE cp.curator_id = p_id AND cp.is_osg AND sp.user_id = p.artist_id)
        + COALESCE((SELECT sum(a.delta) FROM public.osg_point_adjustments a
          WHERE a.curator_id = p_id AND a.user_id = p.artist_id), 0))::bigint,
      COALESCE(t.target_min, pr.osg_weekly_min, 600),
      (SELECT max(a.created_at) FROM public.osg_point_adjustments a
        WHERE a.curator_id = p_id AND a.user_id = p.artist_id AND a.delta < 0)
    FROM public.osg_artist_picks p
    JOIN public.profiles pr ON pr.id = p.user_id
    LEFT JOIN public.osg_member_targets t ON t.curator_id = p.user_id AND t.user_id = p.artist_id
    WHERE p.user_id = p_id;
  ELSE
    RAISE EXCEPTION 'Unknown room kind';
  END IF;
END $$;

-- Streams per member per 24-hour day, counted from p_since.
CREATE FUNCTION public.team_day_streams(p_kind text, p_id uuid, p_since timestamptz)
RETURNS TABLE(user_id uuid, day_index integer, streams bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT q.uid, floor(extract(epoch FROM q.at - p_since) / 86400)::integer, count(*)
  FROM (
    SELECT b.user_id AS uid, b.played_at AS at FROM public.beta_stream_points b
      WHERE p_kind = 'room' AND b.playlist_id = p_id AND b.played_at >= p_since
    UNION ALL
    SELECT s.user_id, s.played_at FROM public.stream_points s
      WHERE p_kind = 'team' AND s.curator_playlist_id = p_id AND s.played_at >= p_since
    UNION ALL
    SELECT s.user_id, s.played_at FROM public.stream_points s
      JOIN public.curator_playlists cp ON cp.id = s.curator_playlist_id
      WHERE p_kind = 'osg' AND cp.curator_id = p_id AND cp.is_osg AND s.played_at >= p_since
  ) q GROUP BY 1, 2
$$;

-- Gives every due room its shared pass check. Safe to call repeatedly: each scheduled time runs once.
CREATE FUNCTION public.run_team_pass_schedule()
RETURNS TABLE(kind text, room_id uuid, passed integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  r record; v_batch uuid; v_count integer; v_ids uuid[];
  v_reason constant text := 'Scheduled pass — minimum points removed';
BEGIN
  FOR r IN
    SELECT pl.id, pl.room_id AS parent, br.owner_id, pl.pass_slot_utc AS slot, pl.min_period_days AS period
    FROM public.beta_room_playlists pl JOIN public.beta_rooms br ON br.id = pl.room_id
    WHERE pl.is_team AND pl.pass_slot_utc IS NOT NULL
      AND public.pass_slot_start(pl.pass_slot_utc, pl.min_period_days, now()) > pl.pass_last_run_at
    FOR UPDATE OF pl SKIP LOCKED
  LOOP
    v_batch := gen_random_uuid();
    WITH ins AS (
      INSERT INTO public.beta_point_adjustments(room_id, playlist_id, user_id, curator_id, delta, reason, batch_id)
      SELECT r.parent, r.id, m.user_id, r.owner_id, -m.min_points, v_reason, v_batch
      FROM public.team_pass_members('room', r.id) m
      WHERE m.min_points > 0 AND m.points >= m.min_points
        AND (m.last_pass_at IS NULL OR public.pass_ends_at(m.last_pass_at, r.slot, r.period) <= now())
      RETURNING user_id)
    SELECT count(*)::integer, array_agg(ins.user_id) INTO v_count, v_ids FROM ins;
    DELETE FROM public.beta_playlist_member_targets t WHERE t.playlist_id = r.id AND t.user_id = ANY(v_ids);
    UPDATE public.beta_room_playlists SET pass_last_run_at = now() WHERE id = r.id;
    kind := 'room'; room_id := r.id; passed := v_count; RETURN NEXT;
  END LOOP;

  FOR r IN
    SELECT cp.id, cp.curator_id, cp.pass_slot_utc AS slot, cp.min_period_days AS period
    FROM public.curator_playlists cp
    WHERE cp.is_team AND NOT cp.is_osg AND cp.pass_slot_utc IS NOT NULL
      AND public.pass_slot_start(cp.pass_slot_utc, cp.min_period_days, now()) > cp.pass_last_run_at
    FOR UPDATE SKIP LOCKED
  LOOP
    v_batch := gen_random_uuid();
    INSERT INTO public.curator_team_point_adjustments(playlist_id, curator_id, user_id, delta, reason, batch_id)
    SELECT r.id, r.curator_id, m.user_id, -m.min_points, v_reason, v_batch
    FROM public.team_pass_members('team', r.id) m
    WHERE m.min_points > 0 AND m.points >= m.min_points
      AND (m.last_pass_at IS NULL OR public.pass_ends_at(m.last_pass_at, r.slot, r.period) <= now());
    GET DIAGNOSTICS v_count = ROW_COUNT;
    UPDATE public.curator_playlists SET pass_last_run_at = now() WHERE id = r.id;
    kind := 'team'; room_id := r.id; passed := v_count; RETURN NEXT;
  END LOOP;

  -- One OSG Artists room per curator, whatever number of OSG playlists they have.
  FOR r IN
    SELECT DISTINCT ON (cp.curator_id) cp.curator_id, cp.pass_slot_utc AS slot, cp.pass_last_run_at AS last_run
    FROM public.curator_playlists cp WHERE cp.is_osg ORDER BY cp.curator_id, cp.created_at, cp.id
  LOOP
    CONTINUE WHEN r.slot IS NULL OR public.pass_slot_start(r.slot, 7, now()) <= r.last_run;
    UPDATE public.curator_playlists SET pass_last_run_at = now()
      WHERE curator_id = r.curator_id AND is_osg AND pass_last_run_at < public.pass_slot_start(r.slot, 7, now());
    CONTINUE WHEN NOT FOUND;
    v_batch := gen_random_uuid();
    INSERT INTO public.osg_point_adjustments(curator_id, user_id, delta, reason, batch_id)
    SELECT r.curator_id, m.user_id, -m.min_points, v_reason, v_batch
    FROM public.team_pass_members('osg', r.curator_id) m
    WHERE m.min_points > 0 AND m.points >= m.min_points
      AND (m.last_pass_at IS NULL OR public.pass_ends_at(m.last_pass_at, r.slot, 7) <= now());
    GET DIAGNOSTICS v_count = ROW_COUNT;
    kind := 'osg'; room_id := r.curator_id; passed := v_count; RETURN NEXT;
  END LOOP;
END $$;

REVOKE EXECUTE ON FUNCTION public.team_pass_members(text, uuid), public.team_day_streams(text, uuid, timestamptz), public.run_team_pass_schedule() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.team_pass_members(text, uuid), public.team_day_streams(text, uuid, timestamptz), public.run_team_pass_schedule() TO service_role;