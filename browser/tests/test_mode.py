"""Tests for one-shot and running-session URL delivery."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from _load import load

M = load("browser_urls.py")


class BrowserURLTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.user_run = self.root / "xdg"
        self.browser_run = self.root / "session"
        self.browser_run.mkdir()
        self.request = self.user_run / "piplayer/browser-url"
        self.systemctl = Mock(return_value=0)

    def launch(self, url):
        return M.launch(url, self.user_run, self.browser_run, self.systemctl)

    def consume(self, fallback=None):
        return M.startup_url(self.user_run, self.browser_run, fallback)

    def test_invalid_urls_do_not_write_or_start(self):
        for value in ("", "http://music.test", "https:///abc", "https://a.test:bad",
                      "https://user@music.test/", "https://music.test/\nfoo",
                      "https://a.test\\evil", "https://a.test/" + "é" * 2048):
            with self.subTest(value=value[:100]), self.assertRaises(ValueError):
                self.launch(value)
        self.systemctl.assert_not_called()
        self.assertFalse(self.request.exists())

    def test_one_shot_precedes_configured_and_default_url(self):
        url = "https://music.test/?q=a%20b&play=1"
        with patch.object(M.os, "replace", wraps=M.os.replace) as replace:
            def start():
                self.assertEqual(self.request.read_text(), url + "\n")
                replace.assert_called_once()
                return 0

            self.systemctl.side_effect = start
            self.assertEqual(self.launch(url), 0)
        self.assertEqual(self.consume("http://configured.test"), url)
        self.assertFalse(self.request.exists())
        self.assertEqual(self.consume("http://configured.test"), "http://configured.test")
        self.assertEqual(self.consume(), M.DEFAULT_URL)

    def test_failed_start_clears_pending_url(self):
        self.systemctl.return_value = 1
        self.assertEqual(self.launch("https://music.test"), 1)
        self.assertFalse(self.request.exists())

    def test_running_session_routes_request_and_waits_for_ack(self):
        self.consume()
        url = "https://music.test/one"

        def accept(request, browser_run):
            self.assertEqual(list(M.pending_urls(browser_run)), [(request, url)])
            M.write_url(request.with_suffix(".done"), "ok")
            return original(request, browser_run)

        original = M.wait_for_navigation
        with patch.object(M, "wait_for_navigation", side_effect=accept):
            self.assertEqual(self.launch(url), 0)
        self.systemctl.assert_not_called()
        self.assertFalse(self.request.exists())
        self.assertEqual(list(self.browser_run.glob("url-*")), [])

    def test_stopping_session_stages_url_for_next_start(self):
        self.consume()
        (self.browser_run / "stopping").touch()
        self.assertEqual(self.launch("https://music.test"), 0)
        self.systemctl.assert_called_once()
        self.assertEqual(self.request.read_text(), "https://music.test\n")
        self.assertEqual(list(self.browser_run.glob("url-*")), [])


if __name__ == "__main__":
    unittest.main()
