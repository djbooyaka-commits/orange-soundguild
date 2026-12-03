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

  -- Pool: $5 per Artist and $3 per Superfan subscription paid in the period.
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
           SUM(CASE WHEN tp.sub_tier = 'artist' THEN 2
                    WHEN tp.sub_tier = 'superfan' THEN 1
                    ELSE 0 END)::bigint AS weighted
    FROM public.track_plays tp
    JOIN public.tracks t ON t.id = tp.track_id
    WHERE tp.created_at >= v_start AND tp.created_at < v_end
      AND tp.sub_tier IN ('artist','superfan')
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

-- Backfill every completed month that has a subscription payment. Existing
-- (user_id, period_start) rows make this safe to retry without double-crediting.
DO $backfill$
DECLARE
  v_period date;
BEGIN
  FOR v_period IN
    SELECT date_trunc('month', paid_at)::date
    FROM public.artist_subscriptions
    WHERE paid_at < date_trunc('month', now())
    GROUP BY 1
    ORDER BY 1
  LOOP
    PERFORM public.run_monthly_royalty_payout(v_period);
  END LOOP;
END;
$backfill$;