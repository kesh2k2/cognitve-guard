"""Run the production risk schema SQL against disposable SQLite storage."""
import re
import sqlite3
import unittest
from pathlib import Path

NATIVE = Path(__file__).resolve().parents[1] / "android/app/src/main/java/com/cognitiveguard/database"
SCHEMA = (NATIVE / "CognitiveGuardDatabase.kt").read_text(encoding="utf-8-sig")
REPOSITORY = (NATIVE / "RiskCheckpointRepository.kt").read_text(encoding="utf-8-sig")
CONTROL = (NATIVE / "UsageHistoryControlRepository.kt").read_text(encoding="utf-8-sig")
TABLES = dict(re.findall(r'const val (TABLE_\w+|INDEX_\w+)\s*=\s*"([^"]+)"', SCHEMA))


def resolve_sql(sql):
    for token, name in {**TABLES, "table": TABLES["TABLE_RISK_CHECKPOINT"]}.items():
        sql = sql.replace("$" + token, name)
    return sql


def statements(name):
    method = SCHEMA.split(f"private fun {name}(", 1)[1].split("private fun ", 1)[0]
    return [resolve_sql(sql) for sql in re.findall(r'"""([\s\S]*?)"""', method)]


class RiskSqliteTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        for method in ("createDailyUsageTable", "createAppUsageSessionsTable",
                       "createUsageHistoryControlTable", "createUsageCoverageTable",
                       "createSessionEndIndex"):
            for sql in statements(method):
                self.db.execute(sql)
        self.db.execute("PRAGMA user_version = 5")
        self.db.execute("INSERT INTO daily_app_usage(usage_date,package_name,updated_at) VALUES ('2026-01-01','test',1)")
        self.db.execute("INSERT INTO app_usage_sessions(package_name,start_timestamp,end_timestamp,duration_ms,usage_date,created_at) VALUES ('test',1,2,1,'2026-01-01',1)")
        self.db.execute("INSERT INTO usage_history_control VALUES (1,'existing',0)")
        self.db.execute("INSERT INTO usage_observed_coverage VALUES (1,2)")
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def upgrade(self):
        self.assertRegex(SCHEMA, r"DATABASE_VERSION = 6")
        self.assertIn("if (oldVersion < 6 && newVersion >= 6) createRiskCheckpointTable(db)", SCHEMA)
        self.db.execute("BEGIN")
        for sql in statements("createRiskCheckpointTable"):
            self.db.execute(sql)
        self.db.execute("PRAGMA user_version = 6")
        self.db.commit()

    def test_upgrade_preserves_every_v5_table_and_adds_paging_index(self):
        def old_rows():
            return {table: self.db.execute(f"SELECT * FROM {table}").fetchall()
                    for key, table in TABLES.items() if key.startswith("TABLE_") and table != "risk_checkpoint"}

        before = old_rows()
        self.upgrade()
        self.assertEqual(before, old_rows())
        self.assertEqual(self.db.execute("PRAGMA user_version").fetchone(), (6,))
        self.assertIn("idx_risk_checkpoint_page",
                      [row[1] for row in self.db.execute("PRAGMA index_list('risk_checkpoint')")])

    def test_checkpoint_uniqueness_and_retention_keep_usage_intact(self):
        self.upgrade()
        self.db.executemany("INSERT INTO risk_checkpoint VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            [(f"week/{i:04}", "week", "2026-01-01", 0, i, 1, "{}", i, i)
                             for i in range(400)] + [("month/1", "month", "2026-01-01", 0, 1, 1, "{}", 1, 1)])
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO risk_checkpoint VALUES ('month/1','month','2026-01-01',0,1,1,'{}',1,1)")
        sql = re.search(r'"""\s*(DELETE FROM \$table[\s\S]*?)"""', REPOSITORY)[1]
        self.db.execute(resolve_sql(sql), (0, "week"))
        self.assertEqual(self.db.execute("SELECT period,count(*) FROM risk_checkpoint GROUP BY period ORDER BY period").fetchall(),
                         [("month", 1), ("week", 365)])
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM app_usage_sessions").fetchone(), (1,))

    def test_history_deletion_rolls_back_or_commits_with_all_usage_evidence(self):
        self.upgrade()
        self.db.execute("INSERT INTO risk_checkpoint VALUES ('week/1','week','2026-01-01',0,1,1,'{}',1,1)")
        self.db.commit()
        deletion_tables = re.findall(r"db.delete\(CognitiveGuardDatabase\.(TABLE_\w+), null, null\)", CONTROL)
        self.assertIn("TABLE_RISK_CHECKPOINT", deletion_tables)
        for commit in (False, True):
            self.db.execute("BEGIN")
            for name in deletion_tables:
                self.db.execute(f"DELETE FROM {TABLES[name]}")
            self.db.execute("UPDATE usage_history_control SET collection_start_ms = 3")
            self.db.commit() if commit else self.db.rollback()
            for name in deletion_tables:
                self.assertEqual(self.db.execute(f"SELECT COUNT(*) FROM {TABLES[name]}").fetchone(),
                                 (0 if commit else 1,))
            expected_cutoff = 3 if commit else 0
            self.assertEqual(self.db.execute("SELECT collection_start_ms FROM usage_history_control").fetchone(),
                             (expected_cutoff,))


if __name__ == "__main__":
    unittest.main()
