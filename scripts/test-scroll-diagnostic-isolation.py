"""Check release isolation and the debug collector's privacy surface."""
from pathlib import Path
import re
import unittest
import xml.etree.ElementTree as ET

SOURCE = Path(__file__).resolve().parents[1] / "android/app/src"
ANDROID = "{http://schemas.android.com/apk/res/android}"


class ScrollIsolationTest(unittest.TestCase):
    def test_release_has_no_diagnostic_component_or_data_path(self):
        release = sorted((SOURCE / "release").rglob("*.kt"))
        scroll_release = [file for file in release if "scrolling" in file.parts]
        self.assertEqual([file.name for file in scroll_release], ["ScrollDiagnosticHooks.kt"])
        stub = scroll_release[0].read_text(encoding="utf-8-sig")
        self.assertEqual(len(re.findall(r"fun .*?= Unit", stub)), 5)
        for source_set in ("main", "release"):
            manifest = SOURCE / source_set / "AndroidManifest.xml"
            if manifest.exists():
                self.assertNotIn("ScrollDiagnosticActivity", manifest.read_text(encoding="utf-8-sig"))
        activity = ET.parse(SOURCE / "debug/AndroidManifest.xml").find(".//activity")
        self.assertTrue(activity.attrib[ANDROID + "name"].endswith("ScrollDiagnosticActivity"))
        self.assertEqual(activity.attrib[ANDROID + "permission"], "android.permission.DUMP")

    def test_sources_use_only_explicit_event_metadata_and_no_storage(self):
        config = ET.parse(SOURCE / "main/res/xml/accessibility_service_config.xml").getroot()
        self.assertEqual(config.attrib[ANDROID + "canRetrieveWindowContent"], "false")
        self.assertNotIn("flagRetrieveInteractiveWindows", str(config.attrib))
        debug = "\n".join(file.read_text(encoding="utf-8-sig") for file in
                          (SOURCE / "debug/java/com/cognitiveguard/scrolling").glob("*.kt"))
        self.assertEqual(set(re.findall(r"\bevent\.(\w+)", debug)), {"packageName", "eventTime", "eventType"})
        self.assertNotRegex(debug, r"getRootInActiveWindow|AccessibilityNodeInfo|\.source\b|getSource\(|\.viewId\b|"
                            r"getContentDescription|SQLite|CognitiveGuardDatabase|SharedPreferences|"
                            r"MediaProjection|NotificationManager|java\.net|Log\.")
        self.assertNotIn("uses-permission", (SOURCE / "debug/AndroidManifest.xml").read_text(encoding="utf-8-sig"))

    def test_previous_processor_remains_disabled(self):
        config = (SOURCE / "main/java/com/cognitiveguard/content/ContentConfig.kt").read_text(encoding="utf-8-sig")
        self.assertIn("EVENT_PROCESSING_ENABLED = false", config)
        self.assertIn("DEFAULT_TRACKING_ENABLED = false", config)


if __name__ == "__main__":
    unittest.main()
