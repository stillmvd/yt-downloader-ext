from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse, quote
import json
import subprocess
import sys
import os
import tempfile
import threading

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
YT_DLP = os.path.join(os.path.dirname(sys.executable), "Scripts", "yt-dlp.exe")
if not os.path.exists(YT_DLP):
    YT_DLP = "yt-dlp"
COOKIES_FILE = os.path.join(SCRIPT_DIR, "cookies.txt")
DOWNLOAD_DIR = os.path.join(SCRIPT_DIR, "downloads")
os.makedirs(DOWNLOAD_DIR, exist_ok=True)

ENV = os.environ.copy()
extra_paths = []
for candidate in [
    os.path.join(os.path.expanduser("~"), "AppData", "Local", "ffmpegio", "ffmpeg-downloader", "ffmpeg", "bin"),
    r"C:\Program Files\nodejs",
    os.path.join(os.path.dirname(sys.executable), "Scripts"),
]:
    if os.path.isdir(candidate) and candidate not in ENV.get("PATH", ""):
        extra_paths.append(candidate)
if extra_paths:
    ENV["PATH"] = ";".join(extra_paths) + ";" + ENV.get("PATH", "")

def base_cmd():
    cmd = [YT_DLP, "--no-warnings", "--js-runtimes", "node"]
    if os.path.exists(COOKIES_FILE):
        cmd += ["--cookies", COOKIES_FILE]
    return cmd

class Handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self._cors()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/download":
            self._handle_download(parse_qs(parsed.query))
        else:
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"YT Downloader Server OK")

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length)) if length else {}
        url = body.get("url", "")

        if not url or "youtube.com" not in url and "youtu.be" not in url:
            self._respond(400, {"error": "Invalid URL"})
            return

        try:
            cmd = base_cmd() + ["-j", url]
            result = subprocess.run(
                cmd, capture_output=True, text=True, timeout=60, env=ENV
            )
            if result.returncode != 0:
                self._respond(500, {"error": result.stderr.strip()})
                return

            info = json.loads(result.stdout)
            raw = info.get("formats", [])

            heights = set()
            audio_only = []
            for f in raw:
                has_v = f.get("vcodec", "none") != "none"
                has_a = f.get("acodec", "none") != "none"
                if has_v and f.get("height"):
                    heights.add((f["height"], f.get("fps") or 30))
                if has_a and not has_v:
                    abr = f.get("abr") or f.get("tbr") or 0
                    audio_only.append({
                        "format_id": f.get("format_id"),
                        "quality": f.get("format_note", ""),
                        "ext": "m4a",
                        "acodec": f.get("acodec"),
                        "abr": abr,
                        "filesize": f.get("filesize") or f.get("filesize_approx"),
                    })

            formats = []
            for h, fps in sorted(heights, reverse=True):
                label = f"{h}p{fps}" if fps > 30 else f"{h}p"
                fmt_str = f"bestvideo[height={h}]+bestaudio/best[height={h}]"
                vf = [f for f in raw if f.get("height") == h and f.get("vcodec", "none") != "none"]
                best_v = max(vf, key=lambda x: (x.get("tbr") or 0), default=None)
                best_a = max(
                    [f for f in raw if f.get("acodec", "none") != "none" and f.get("vcodec", "none") == "none"],
                    key=lambda x: (x.get("abr") or x.get("tbr") or 0), default=None
                )
                est_size = None
                if best_v and best_a:
                    dur = info.get("duration", 0)
                    v_size = best_v.get("filesize") or best_v.get("filesize_approx") or (best_v.get("tbr", 0) * 1000 / 8 * dur if dur else 0)
                    a_size = best_a.get("filesize") or best_a.get("filesize_approx") or (best_a.get("abr", 0) * 1000 / 8 * dur if dur else 0)
                    est_size = int(v_size + a_size) if v_size and a_size else None

                formats.append({
                    "format_id": fmt_str,
                    "quality": label,
                    "ext": "mp4",
                    "height": h,
                    "fps": fps,
                    "filesize": est_size,
                    "hasVideo": True,
                    "hasAudio": True,
                })

            seen_a = set()
            for a in sorted(audio_only, key=lambda x: -(x.get("abr") or 0)):
                key = (a.get("acodec"), a.get("quality"))
                if key in seen_a:
                    continue
                seen_a.add(key)
                formats.append({
                    "format_id": a["format_id"],
                    "quality": a.get("quality", ""),
                    "ext": a["ext"],
                    "acodec": a.get("acodec"),
                    "filesize": a.get("filesize"),
                    "hasVideo": False,
                    "hasAudio": True,
                })

            self._respond(200, {
                "title": info.get("title", "video"),
                "formats": formats,
                "videoId": info.get("id", ""),
            })
        except subprocess.TimeoutExpired:
            self._respond(500, {"error": "Timeout"})
        except Exception as e:
            self._respond(500, {"error": str(e)})

    def _handle_download(self, params):
        url = params.get("url", [""])[0]
        fmt = params.get("format", ["best"])[0]
        title = params.get("title", ["video"])[0]

        if not url:
            self.send_response(400)
            self.end_headers()
            return

        import uuid
        job_id = uuid.uuid4().hex[:8]
        out_path = os.path.join(DOWNLOAD_DIR, f"{job_id}.%(ext)s")

        try:
            cmd = base_cmd() + [
                "-f", fmt,
                "-o", out_path,
                "--no-playlist",
                "--merge-output-format", "mp4",
                "--postprocessor-args", "ffmpeg:-movflags +faststart",
                url,
            ]
            result = subprocess.run(
                cmd, capture_output=True, text=True, timeout=600, env=ENV
            )

            if result.returncode != 0:
                self._send_error(result.stderr.strip())
                return

            filepath = None
            for f in os.listdir(DOWNLOAD_DIR):
                if f.startswith(job_id) and not f.endswith(".part"):
                    filepath = os.path.join(DOWNLOAD_DIR, f)
                    break

            if not filepath or not os.path.exists(filepath):
                self._send_error("File not found after download")
                return

            ext = filepath.rsplit(".", 1)[-1]
            safe_title = "".join(c if c not in '<>"/\\|?*' else "" for c in title).replace(":", " -").strip()
            filename = f"{safe_title}.{ext}"

            filesize = os.path.getsize(filepath)
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/octet-stream")
            ascii_name = filename.encode("ascii", "replace").decode()
            encoded_name = quote(filename)
            self.send_header("Content-Disposition",
                             f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{encoded_name}")
            self.send_header("Content-Length", str(filesize))
            self.end_headers()

            with open(filepath, "rb") as f:
                while chunk := f.read(65536):
                    self.wfile.write(chunk)

            threading.Timer(30, lambda: os.remove(filepath) if os.path.exists(filepath) else None).start()

        except subprocess.TimeoutExpired:
            self._send_error("Download timeout (10 min)")
        except Exception as e:
            self._send_error(str(e))

    def _send_error(self, msg):
        self.send_response(500)
        self._cors()
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(msg.encode("utf-8", "replace"))

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _respond(self, code, data):
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def log_message(self, format, *args):
        print(f"[server] {args[0]}")

if __name__ == "__main__":
    port = 18756
    server = HTTPServer(("127.0.0.1", port), Handler)
    print(f"YT Downloader server running on http://127.0.0.1:{port}")
    server.serve_forever()
