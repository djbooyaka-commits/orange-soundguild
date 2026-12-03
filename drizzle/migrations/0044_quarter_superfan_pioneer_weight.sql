CREATE OR REPLACE FUNCTION public.run_monthly_royalty_payout(p_period_start date DEFAULT NULL::date)
RETURNS TABLE(paid_user_id uuid, paid_amount_cents integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_start date;
  v_end date;
  v_pool_cents bigint;
BEGIN
  v_start := COALESCE(p_period_start, (date_trunc('month', now() - interval '1 month'))::date);
  v_end := (v_start + interval '1 month')::date;

  SELECT COALESCE(SUM(
    CASE WHEN tier = 'artist' THEN 500
         WHEN tier = 'superfan' THEN 300
         ELSE 0 END
  ), 0)
    INTO v_pool_cents
  FROM public.artist_subscriptions
  WHERE paid_at >= v_start AND paid_at < v_end;

  IF v_pool_cents <= 0 THEN RETURN; END IF;

  RETURN QUERY
  WITH artist_plays AS (
    SELECT t.user_id AS artist_user_id,
           SUM(CASE WHEN tp.sub_tier = 'artist' THEN 8
                    WHEN tp.sub_tier = 'superfan' THEN 4
                    WHEN tp.sub_tier = 'pioneer' THEN 1
                    ELSE 0 END)::bigint AS weighted
    FROM public.track_plays tp
    JOIN public.tracks t ON t.id = tp.track_id
    WHERE tp.created_at >= v_start AND tp.created_at < v_end
      AND tp.sub_tier IN ('artist','superfan','pioneer')
    GROUP BY t.user_id
  ),
  eligible_plays AS (
    SELECT * FROM artist_plays ap
    WHERE ap.weighted > 0 AND public.is_royalty_eligible(ap.artist_user_id)
  ),
  totals AS (
    SELECT COALESCE(SUM(weighted), 0)::bigint AS total_weighted
    FROM eligible_plays
  ),
  computed AS (
    SELECT ep.artist_user_id AS uid,
           ep.weighted,
           totals.total_weighted,
           ((v_pool_cents * ep.weighted) / totals.total_weighted)::integer AS amt
    FROM eligible_plays ep
    CROSS JOIN totals
    WHERE totals.total_weighted > 0
  ),
  inserted AS (
    INSERT INTO public.royalty_payouts(user_id, period_start, pool_cents,
      artist_weighted_plays, total_weighted_plays, amount_cents)
    SELECT c.uid, v_start, v_pool_cents::integer, c.weighted, c.total_weighted, c.amt
    FROM computed c
    WHERE c.amt > 0
    ON CONFLICT (user_id, period_start) DO NOTHING
    RETURNING user_id, amount_cents
  ),
  credited AS (
    UPDATE public.profiles p
    SET credit_balance_cents = credit_balance_cents + i.amount_cents
    FROM inserted i
    WHERE p.id = i.user_id
    RETURNING p.id, i.amount_cents
  )
  SELECT id, amount_cents FROM credited;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_royalty_pool_summary(p_period_start date DEFAULT NULL::date)
RETURNS TABLE(period_start date, artist_subs bigint, superfan_subs bigint, artist_pool_cents bigint, superfan_pool_cents bigint, pool_cents bigint, total_weighted_plays bigint, eligible_artists bigint, paid_out_cents bigint)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_start date;
  v_end date;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  v_start := COALESCE(p_period_start, date_trunc('month', now())::date);
  v_end := (v_start + interval '1 month')::date;

  RETURN QUERY
  WITH subs AS (
    SELECT
      COUNT(*) FILTER (WHERE tier = 'artist')::bigint AS a_count,
      COUNT(*) FILTER (WHERE tier = 'superfan')::bigint AS s_count
    FROM public.artist_subscriptions
    WHERE paid_at >= v_start AND paid_at < v_end
  ),
  plays AS (
    SELECT t.user_id AS artist_user_id,
           SUM(CASE WHEN tp.sub_tier = 'artist' THEN 8
                    WHEN tp.sub_tier = 'superfan' THEN 4
                    WHEN tp.sub_tier = 'pioneer' THEN 1
                    ELSE 0 END)::bigint AS weighted
    FROM public.track_plays tp
    JOIN public.tracks t ON t.id = tp.track_id
    WHERE tp.created_at >= v_start AND tp.created_at < v_end
      AND tp.sub_tier IN ('artist','superfan','pioneer')
    GROUP BY t.user_id
  ),
  eligible AS (
    SELECT * FROM plays WHERE weighted > 0 AND public.is_royalty_eligible(artist_user_id)
  ),
  paid AS (
    SELECT COALESCE(SUM(amount_cents), 0)::bigint AS cents
    FROM public.royalty_payouts rp
    WHERE rp.period_start = v_start
  )
  SELECT
    v_start,
    subs.a_count,
    subs.s_count,
    (subs.a_count * 500)::bigint,
    (subs.s_count * 300)::bigint,
    (subs.a_count * 500 + subs.s_count * 300)::bigint,
    COALESCE((SELECT SUM(weighted) FROM eligible), 0)::bigint,
    COALESCE((SELECT COUNT(*) FROM eligible), 0)::bigint,
    (SELECT cents FROM paid)
  FROM subs;
END;
$function$;