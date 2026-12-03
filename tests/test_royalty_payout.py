import unittest
from pathlib import Path


class RoyaltyPayoutMigrationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        migration = (
            Path(__file__).parents[1]
            / "drizzle/migrations/0042_fix_royalty_payout_dates_and_backfill.sql"
        )
        cls.sql = migration.read_text()
        pioneer_migration = (
            Path(__file__).parents[1]
            / "drizzle/migrations/0044_quarter_superfan_pioneer_weight.sql"
        )
        cls.pioneer_sql = pioneer_migration.read_text()

    def test_pool_uses_actual_payment_date(self):
        self.assertIn("WHERE paid_at >= v_start AND paid_at < v_end", self.sql)
        self.assertNotIn("FROM public.artist_subscriptions\n  WHERE created_at", self.sql)

    def test_pool_contributions_are_five_and_three_dollars(self):
        self.assertIn("WHEN tier = 'artist' THEN 500", self.sql)
        self.assertIn("WHEN tier = 'superfan' THEN 300", self.sql)

    def test_pioneer_streams_count_at_quarter_superfan_weight(self):
        self.assertIn("WHEN tp.sub_tier = 'artist' THEN 8", self.pioneer_sql)
        self.assertIn("WHEN tp.sub_tier = 'superfan' THEN 4", self.pioneer_sql)
        self.assertIn("WHEN tp.sub_tier = 'pioneer' THEN 1", self.pioneer_sql)
        self.assertIn("AND tp.sub_tier IN ('artist','superfan','pioneer')", self.pioneer_sql)

    def test_admin_preview_uses_the_same_pioneer_weight(self):
        self.assertEqual(self.pioneer_sql.count("WHEN tp.sub_tier = 'artist' THEN 8"), 2)
        self.assertEqual(self.pioneer_sql.count("WHEN tp.sub_tier = 'pioneer' THEN 1"), 2)

    def test_backfill_excludes_the_unfinished_month(self):
        self.assertIn("WHERE paid_at < date_trunc('month', now())", self.sql)

    def test_repeat_runs_cannot_duplicate_monthly_payouts(self):
        self.assertIn("ON CONFLICT (user_id, period_start) DO NOTHING", self.sql)
        self.assertIn("FROM inserted i", self.sql)


if __name__ == "__main__":
    unittest.main()
