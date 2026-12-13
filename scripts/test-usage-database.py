"""Check the Android schema and history-reset invariants in isolated SQLite databases."""

from pathlib import Path
import re
import sqlite3
import unittest
from contextlib import closing


SCHEMA = (Path(__file__).resolve().parents[1] / "android/app/src/main/java/com/cognitiveguard"
          / "database/CognitiveGuardDatabase.kt").read_text(encoding="utf-8")


def statements():
    names = dict(re.findall(r'const val ((?:TABLE|INDEX)_\w+)\s*=\s*"([^"]+)"', SCHEMA))
    ddl = re.findall(r'"""\s*(CREATE (?:TABLE|INDEX)[\s\S]+?)"""', SCHEMA)
    # The Android helper creates tables before the v5 index regardless of method order.
    return [re.sub(r'\$((?:TABLE|INDEX)_\w+)', lambda match: names[match[1]], statement)
            for statement in sorted(ddl, key=lambda sql: sql.startswith("CREATE INDEX"))]


def seed(db):
    db.execute("""INSERT INTO daily_app_usage
                (usage_date, package_name, duration_ms, first_timestamp, last_timestamp, updated_at)
                VALUES ('2026-03-08','fixture',100,100,200,200)""")
    db.execute("""INSERT INTO app_usage_sessions
                (usage_date, package_name, duration_ms, start_timestamp, end_timestamp, created_at)
                VALUES ('2026-03-08','fixture',100,100,200,200)""")
    db.commit()


class UsageDatabaseTest(unittest.TestCase):
    def test_additive_migration_preserves_existing_daily_and_session_rows(self):
        with closing(sqlite3.connect(":memory:")) as db:
            schema = list(statements())
            for statement in schema:
                if all(name not in statement for name in ("usage_history_control", "usage_observed_coverage", "idx_session_end_time")):
                    db.execute(statement)
            seed(db)
            for statement in schema:
                if any(name in statement for name in ("usage_history_control", "usage_observed_coverage", "idx_session_end_time")):
                    db.execute(statement)
            self.assertEqual(db.execute("SELECT duration_ms FROM daily_app_usage").fetchall(), [(100,)])
            self.assertEqual(db.execute("SELECT duration_ms FROM app_usage_sessions").fetchall(), [(100,)])
            self.assertEqual(db.execute("SELECT COUNT(*) FROM usage_history_control").fetchone(), (0,))

    def test_reset_cutoff_and_both_deletions_commit_or_roll_back_together(self):
        with closing(sqlite3.connect(":memory:")) as db:
            for statement in statements():
                db.execute(statement)
            seed(db)
            db.execute("INSERT INTO usage_history_control VALUES (1, 'import', 0)")
            db.execute("INSERT INTO usage_observed_coverage VALUES (100, 200)")
            db.commit()
            with self.assertRaises(sqlite3.IntegrityError), db:
                db.execute("DELETE FROM daily_app_usage")
                db.execute("DELETE FROM app_usage_sessions")
                db.execute("DELETE FROM usage_observed_coverage")
                db.execute("UPDATE usage_history_control SET collection_start_ms=-1")
            self.assertEqual(db.execute("SELECT COUNT(*) FROM daily_app_usage").fetchone(), (1,))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM app_usage_sessions").fetchone(), (1,))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM usage_observed_coverage").fetchone(), (1,))
            with db:
                db.execute("DELETE FROM daily_app_usage")
                db.execute("DELETE FROM app_usage_sessions")
                db.execute("DELETE FROM usage_observed_coverage")
                db.execute("UPDATE usage_history_control SET collection_start_ms=200")
            self.assertEqual(db.execute("SELECT COUNT(*) FROM daily_app_usage").fetchone(), (0,))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM app_usage_sessions").fetchone(), (0,))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM usage_observed_coverage").fetchone(), (0,))
            self.assertEqual(db.execute("SELECT collection_start_ms FROM usage_history_control").fetchone(), (200,))

    def test_recent_end_index_preserves_overlap_results_and_reduces_sqlite_work(self):
        with closing(sqlite3.connect(":memory:")) as db:
            schema = list(statements())
            end_index = next(statement for statement in schema if "idx_session_end_time" in statement)
            for statement in schema:
                if statement != end_index:
                    db.execute(statement)
            db.executemany(
                """INSERT INTO app_usage_sessions
                (usage_date, package_name, duration_ms, start_timestamp, end_timestamp, created_at)
                VALUES ('2026-03-08','fixture',50,?,?,?)""",
                ((i * 100, i * 100 + 50, i * 100 + 50) for i in range(1, 100001)),
            )
            bounds = (10000100, 9990000)
            before_query = ("SELECT package_name,start_timestamp,end_timestamp,usage_date "
                            "FROM app_usage_sessions WHERE start_timestamp < ? AND end_timestamp > ? "
                            "ORDER BY start_timestamp ASC,id ASC")

            def measure(query):
                instructions = 0

                def tick():
                    nonlocal instructions
                    instructions += 1
                    return 0

                db.set_progress_handler(tick, 1)
                try:
                    return db.execute(query, bounds).fetchall(), instructions
                finally:
                    db.set_progress_handler(None, 0)

            before, before_steps = measure(before_query)
            db.execute(end_index)
            after, after_steps = measure(before_query.replace("FROM app_usage_sessions",
                                                               "FROM app_usage_sessions INDEXED BY idx_session_end_time"))
            self.assertEqual(len(before), 101)
            self.assertEqual(after, before)
            self.assertLess(after_steps, before_steps // 10)
            print(f"SQLite recent overlap fixture: {before_steps:,} to {after_steps:,} VM instructions")


if __name__ == "__main__":
    unittest.main()
