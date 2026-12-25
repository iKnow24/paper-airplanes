"""Drive a headless Chrome over its DevTools socket, using only the Python standard library."""
import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
FLAGS = [
    "--headless=new", "--remote-allow-origins=*", "--no-first-run", "--no-default-browser-check",
    "--hide-scrollbars", "--mute-audio", "--disable-extensions", "--disable-background-networking",
    "--allow-file-access-from-files", "--force-color-profile=srgb",
]


class Page:
    """One Chrome with one tab. Opens a local page and waits until it sets window.READY."""

    def __init__(self, path, port=9620, width=1080, height=1350):
        self.profile = tempfile.mkdtemp()
        self.process = subprocess.Popen(
            [CHROME, *FLAGS, f"--remote-debugging-port={port}", f"--user-data-dir={self.profile}", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        try:
            self._connect(port)
            self("Page.enable")
            self("Runtime.enable")
            self("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=1, mobile=False)
            self("Page.navigate", url=Path(path).resolve().as_uri())
            self._wait_until_ready()
        except BaseException:
            self.close()
            raise

    def _connect(self, port):
        for _ in range(100):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2) as reply:
                    pages = [t for t in json.load(reply) if t["type"] == "page"]
                if pages:
                    break
            except OSError:
                pass
            time.sleep(0.1)
        else:
            raise RuntimeError("Chrome did not start")
        path = pages[0]["webSocketDebuggerUrl"].split(str(port), 1)[1]
        self.socket = socket.create_connection(("127.0.0.1", port))
        key = base64.b64encode(os.urandom(16)).decode()
        self.socket.sendall((
            f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        ).encode())
        self.stream = self.socket.makefile("rb", 1 << 20)
        while self.stream.readline().strip():
            pass
        self.calls = 0

    def _wait_until_ready(self):
        for _ in range(600):
            time.sleep(0.1)
            if self.js("window.ERR || null"):
                raise RuntimeError(self.js("window.ERR"))
            if self.js("window.READY || 0"):
                return
        raise RuntimeError("the page never got ready")

    def _send(self, data):
        mask, size = os.urandom(4), len(data)
        if size < 126:
            head = b"\x81" + bytes([0x80 | size])
        elif size < 65536:
            head = b"\x81\xfe" + struct.pack(">H", size)
        else:
            head = b"\x81\xff" + struct.pack(">Q", size)
        self.socket.sendall(head + mask + bytes(c ^ mask[i & 3] for i, c in enumerate(data)))

    def _receive(self):
        message = b""
        while True:
            first, second = self.stream.read(2)
            size = second & 127
            if size == 126:
                size = struct.unpack(">H", self.stream.read(2))[0]
            elif size == 127:
                size = struct.unpack(">Q", self.stream.read(8))[0]
            data = self.stream.read(size)
            if first & 15 in (9, 10):  # ping and pong
                continue
            message += data
            if first & 128:
                return message

    def __call__(self, method, **params):
        self.calls += 1
        self._send(json.dumps({"id": self.calls, "method": method, "params": params}).encode())
        while True:
            reply = json.loads(self._receive())
            if reply.get("id") == self.calls:
                if "error" in reply:
                    raise RuntimeError(f"{method}: {reply['error']}")
                return reply["result"]

    def js(self, code):
        reply = self("Runtime.evaluate", expression=code, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in reply:
            raise RuntimeError(json.dumps(reply["exceptionDetails"])[:900])
        return reply["result"].get("value")

    def picture(self, quality=94):
        reply = self("Page.captureScreenshot", format="jpeg", quality=quality, optimizeForSpeed=True)
        return base64.b64decode(reply["data"])

    def close(self):
        try:
            self("Browser.close")
            self.process.wait(5)
        except Exception:
            self.process.terminate()
            self.process.wait(5)
        shutil.rmtree(self.profile, ignore_errors=True)
