-- 067: Store what is owed on credit cards and mortgages as a NEGATIVE balance.
--
-- RUN THIS BEFORE deploying the matching app code. The old code shows the same net
-- worth either way; the new code would count an unconverted positive debt as an asset.
--
-- Until now a debt could be entered as a positive number, so paying it off increased
-- it. For each card/mortgage, take the last balance the user stated (the latest
-- balance adjustment, or else the opening balance). If it was positive it meant
-- "owed", so the live balance must drop by twice that amount. Only the opening anchor
-- (accounts.balance) moves; transactions and the immutable adjustment log do not.
--
-- The column comment doubles as the "already applied" marker, so a re-run is a no-op.
DO $$
BEGIN
  IF COALESCE(col_description('public.accounts'::regclass,
       (SELECT attnum FROM pg_attribute
        WHERE attrelid = 'public.accounts'::regclass AND attname = 'balance')), '')
     LIKE '%negative while money is owed%' THEN
    RAISE NOTICE '067 already applied, skipping';
    RETURN;
  END IF;

  UPDATE public.accounts a
  SET balance = a.balance - 2 * s.stated
  FROM (
    SELECT acc.id, COALESCE(adj.new_balance, acc.balance) AS stated
    FROM public.accounts acc
    LEFT JOIN LATERAL (
      SELECT l.new_balance
      FROM public.account_balance_adjustments l
      JOIN public.transactions t ON t.id = l.transaction_id
      WHERE l.account_id = acc.id
      ORDER BY l.created_at DESC
      LIMIT 1
    ) adj ON true
    WHERE acc.type IN ('CREDIT_CARD', 'MORTGAGE')
  ) s
  WHERE a.id = s.id AND s.stated > 0;

  COMMENT ON COLUMN public.accounts.balance IS
    'Opening anchor (live balance = this + transactions; INVESTMENT: sum of holdings + cash). CREDIT_CARD and MORTGAGE: negative while money is owed.';
END $$;
