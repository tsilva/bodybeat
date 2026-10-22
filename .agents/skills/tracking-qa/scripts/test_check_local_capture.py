"""Exercise privacy failures using synthetic files in disposable Git repositories."""

from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
from check_local_capture import audit


class CapturePrivacyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Path(self.temp.name).resolve()
        subprocess.run(
            ["git", "init", "--quiet", str(self.repo)], check=True,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        (self.repo / ".gitignore").write_text("work/\n")
        self.capture = self.repo / "work/tracking/synthetic"
        self.capture.mkdir(parents=True)
        (self.capture / "recording.webm").write_bytes(b"synthetic video placeholder")
        (self.capture / "baseline.json").write_text('{"frames": []}')

    def test_ignored_capture_passes_without_changing_files(self):
        before = {p.name: p.read_bytes() for p in self.capture.iterdir()}
        result = audit(self.repo, str(self.capture))
        self.assertEqual(result["checked_capture_files"], 2)
        self.assertEqual(result["capture_bytes"], sum(map(len, before.values())))
        self.assertEqual(before, {p.name: p.read_bytes() for p in self.capture.iterdir()})

    def test_namespace_is_checked_before_first_recording(self):
        self.assertEqual(audit(self.repo)["checked_capture_files"], 0)
        (self.repo / ".gitignore").write_text("")
        with self.assertRaisesRegex(ValueError, "unignored"):
            audit(self.repo)

    def test_force_staged_capture_is_rejected_without_unstaging(self):
        subprocess.run(
            ["git", "-C", str(self.repo), "add", "-f", "work/tracking/synthetic/recording.webm"],
            check=True,
        )
        for capture in (None, str(self.capture)):
            with self.assertRaisesRegex(ValueError, "tracked or staged"):
                audit(self.repo, capture)
        tracked = subprocess.check_output(["git", "-C", str(self.repo), "ls-files"])
        self.assertIn(b"recording.webm", tracked)

    def test_unignored_candidate_is_rejected(self):
        (self.capture / ".gitignore").write_text("!leak.json\n")
        (self.capture / "leak.json").write_text("{}")
        # Make the directory traversable while retaining the namespace probe ignore.
        (self.repo / ".gitignore").write_text("work/tracking/*\n!work/tracking/synthetic/\nwork/tracking/synthetic/*\n")
        with self.assertRaisesRegex(ValueError, "unignored"):
            audit(self.repo, str(self.capture))

    def test_outside_paths_and_symlink_escapes_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "beneath"):
            audit(self.repo, "public/capture")
        outside = self.repo / "outside"
        outside.mkdir()
        (self.capture / "escape").symlink_to(outside, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "symlink"):
            audit(self.repo, str(self.capture))
        (self.capture / "escape").unlink()
        alias = self.capture.parent / "alias"
        alias.symlink_to(self.capture, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "symlink"):
            audit(self.repo, str(alias))

    def test_missing_or_empty_recording_is_rejected(self):
        (self.capture / "recording.webm").unlink()
        with self.assertRaisesRegex(ValueError, "nonempty"):
            audit(self.repo, str(self.capture))
        (self.capture / "recording.webm").touch()
        with self.assertRaisesRegex(ValueError, "nonempty"):
            audit(self.repo, str(self.capture))


if __name__ == "__main__":
    unittest.main()
