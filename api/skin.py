"""Research-only skin classification for authenticated accounts; no image storage or third-party image APIs."""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
import hashlib
import hmac
import json
import os
import re
import tempfile
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, HTTPRedirectHandler, build_opener

SIZE = 224
BODY_SIZE = SIZE * SIZE * 3
VERSION = "vit-skin-q8-v1"
LABELS = ["Acne", "Actinic Keratosis", "Benign Tumors", "Bullous", "Candidiasis", "Drug Eruption", "Eczema", "Infestations Bites", "Lichen", "Lupus", "Moles", "Psoriasis", "Rosacea", "Seborrh Keratoses", "Skin Cancer", "Sun Sunlight Damage", "Tinea", "Unknown Normal", "Vascular Tumors", "Vasculitis", "Vitiligo", "Warts"]
MODEL_DIR = Path.cwd() / "server_models" / "skin"
if not MODEL_DIR.is_dir():
    MODEL_DIR = Path(__file__).resolve().parent.parent / "server_models" / "skin"
_session = None
_inference_lock = threading.Lock()


class ApiError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def require_enabled():
    if os.environ.get("TIBYAN_SKIN_SERVER_ENABLED") != "true":
        raise ApiError(503, "DISABLED", "الفحص البحثي على الخادم غير مفعّل.")


def authenticate(header):
    if not header or not header.startswith("Bearer ") or not header[7:].strip() or len(header) > 8192:
        raise ApiError(401, "AUTH_REQUIRED", "سجّل الدخول أولًا لإجراء الفحص البحثي.")
    url = (os.environ.get("SUPABASE_URL") or os.environ.get("VITE_SUPABASE_URL") or "").rstrip("/")
    key = os.environ.get("VITE_SUPABASE_ANON_KEY") or os.environ.get("SUPABASE_ANON_KEY")
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment or not key:
        raise ApiError(503, "AUTH_SETUP", "إعدادات مصادقة Supabase على الخادم غير مكتملة.")
    req = Request(url + "/auth/v1/user", headers={"apikey": key, "Authorization": header, "Accept": "application/json"})
    try:
        with build_opener(NoRedirect()).open(req, timeout=8) as response:
            user = json.loads(response.read(65536))
    except HTTPError as exc:
        if exc.code in (401, 403):
            raise ApiError(401, "AUTH_INVALID", "انتهت جلسة الدخول. سجّل الدخول مجددًا.") from None
        raise ApiError(503, "AUTH_UNAVAILABLE", "تعذر التحقق من الحساب مؤقتًا.") from None
    except (URLError, TimeoutError, ValueError, OSError):
        raise ApiError(503, "AUTH_UNAVAILABLE", "تعذر التحقق من الحساب مؤقتًا.") from None
    user_id = user.get("id") if isinstance(user, dict) else None
    if not isinstance(user_id, str) or not user_id.strip():
        raise ApiError(401, "AUTH_INVALID", "تعذر التحقق من حسابك. سجّل الدخول مجددًا.")
    if user.get("is_anonymous") is True:
        raise ApiError(403, "AUTH_REQUIRED", "سجّل الدخول بحساب مسجل لإجراء الفحص البحثي.")
    return user_id


def read_model_manifest(directory):
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    config = json.loads((directory / "config.json").read_text(encoding="utf-8"))
    proc = json.loads((directory / "preprocessor_config.json").read_text(encoding="utf-8"))
    if (manifest.get("source") != "LaurianeMD/vit-skin-disease" or
        not str(manifest.get("revision", "")).startswith("1b4fcca") or
        manifest.get("format") != "onnx-int8" or manifest.get("labels") != LABELS or
        [config.get("id2label", {}).get(str(i)) for i in range(22)] != LABELS):
        raise ValueError("Model identity or class order mismatch")
    if (proc.get("size") != {"height": SIZE, "width": SIZE} or
        proc.get("image_mean") != [0.5]*3 or proc.get("image_std") != [0.5]*3 or
        abs(float(proc.get("rescale_factor", 0))-1/255) > 1e-9 or proc.get("resample") != 2):
        raise ValueError("Model preprocessing mismatch")
    expected_size = manifest.get("bytes")
    expected_hash = manifest.get("sha256", "")
    if (type(expected_size) is not int or not 0 < expected_size <= 100 * 1024 * 1024 or
        not isinstance(expected_hash, str) or not re.fullmatch(r"[a-fA-F0-9]{64}", expected_hash)):
        raise ValueError("Invalid model manifest size or digest")
    return manifest


def verify_model(directory, path=None):
    manifest = read_model_manifest(directory)
    path = directory / "model_quantized.onnx" if path is None else Path(path)
    if path.stat().st_size != manifest.get("bytes"):
        raise ValueError("Model size mismatch")
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    if not hmac.compare_digest(digest.hexdigest(), str(manifest.get("sha256", "")).lower()):
        raise ValueError("Model checksum mismatch")
    return path


def resolve_model_file(directory):
    """Use the local model in development; fetch only verified weights on Vercel."""
    manifest = read_model_manifest(directory)
    local_path = directory / "model_quantized.onnx"
    if local_path.is_file():
        return verify_model(directory, local_path)

    expected_size = manifest["bytes"]
    expected_hash = manifest["sha256"].lower()
    # Cache is per function instance, not permanent storage. Never store patient images here.
    cache_dir = Path(tempfile.gettempdir()) / ("tibyan-skin-" + expected_hash)
    cache_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    cached = cache_dir / "model_quantized.onnx"
    if cached.is_file():
        try:
            return verify_model(directory, cached)
        except (ValueError, OSError):
            cached.unlink(missing_ok=True)

    # Only this repository and a full immutable commit SHA are accepted.
    revision = os.environ.get("TIBYAN_SKIN_MODEL_COMMIT", "").strip()
    if not re.fullmatch(r"[a-fA-F0-9]{40}", revision):
        raise ApiError(503, "MODEL_SETUP", "إعداد معرّف نسخة النموذج على الخادم غير مكتمل.")
    url = ("https://raw.githubusercontent.com/alamalraawi-web/Tebyan/" + revision +
           "/server_models/skin/model_quantized.onnx")
    req = Request(url, headers={"Accept": "application/octet-stream", "User-Agent": "TIBYAN-Skin/1.0"})
    tmp_path = None
    try:
        deadline = time.monotonic() + 40
        total = 0
        digest = hashlib.sha256()
        with tempfile.NamedTemporaryFile(dir=cache_dir, prefix="model-", suffix=".part", delete=False) as out:
            tmp_path = Path(out.name)
            with build_opener(NoRedirect()).open(req, timeout=10) as response:
                while True:
                    if time.monotonic() > deadline:
                        raise TimeoutError("Model download exceeded time budget")
                    chunk = response.read(256 * 1024)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > expected_size:
                        raise ValueError("Downloaded model too large")
                    digest.update(chunk)
                    out.write(chunk)
        if total != expected_size or not hmac.compare_digest(digest.hexdigest(), expected_hash):
            raise ValueError("Downloaded model checksum or size mismatch")
        os.replace(tmp_path, cached)
        return cached
    except (OSError, URLError, ValueError) as exc:
        print("Tibyan model download failure:", type(exc).__name__, flush=True)
        raise ApiError(503, "MODEL_DOWNLOAD", "تعذر تجهيز النموذج على الخادم. حاول مجددًا لاحقًا.") from None
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)


def get_session():
    global _session
    if _session is None:
        import onnxruntime as ort
        path = resolve_model_file(MODEL_DIR)
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        candidate = ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])
        inputs, outputs = candidate.get_inputs(), candidate.get_outputs()
        if (len(inputs) != 1 or inputs[0].name != "pixel_values" or inputs[0].type != "tensor(float)" or
            len(inputs[0].shape) != 4 or list(inputs[0].shape[1:]) != [3, SIZE, SIZE] or
            not any(o.name == "logits" for o in outputs)):
            raise ValueError("Unexpected ONNX input/output")
        _session = candidate
    return _session


def prepare_input(raw):
    import numpy as np
    if len(raw) != BODY_SIZE:
        raise ValueError("Invalid RGB byte count")
    # Identical normalization to the original JS: value / 127.5 - 1, then Float32.
    rgb = np.frombuffer(raw, dtype=np.uint8).reshape(SIZE, SIZE, 3)
    return np.ascontiguousarray((rgb.transpose(2, 0, 1)[None, ...].astype(np.float64) / 127.5 - 1).astype(np.float32))


def softmax(logits):
    import numpy as np
    x = np.asarray(logits, dtype=np.float64)
    if x.shape != (1, 22) or not np.isfinite(x).all():
        raise ValueError("Invalid model output")
    exp = np.exp(x[0] - x.max())
    return (exp / exp.sum()).tolist()


def classify(raw):
    if not _inference_lock.acquire(blocking=False):
        raise ApiError(429, "BUSY", "الخادم مشغول بتحليل آخر. حاول بعد قليل.")
    try:
        start = time.perf_counter()
        cold = _session is None
        session = get_session()
        ready = time.perf_counter()
        scores = softmax(session.run(["logits"], {"pixel_values": prepare_input(raw)})[0])
        return {"ok": True, "modelVersion": VERSION, "scores": scores,
                "timings": {"coldStart": cold, "initMs": round((ready-start)*1000),
                            "inferenceMs": round((time.perf_counter()-ready)*1000)}}
    finally:
        _inference_lock.release()


class handler(BaseHTTPRequestHandler):
    # Do not log request headers, tokens, or image bodies.
    def log_message(self, format, *args):
        return

    def reply(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store, private")
        self.send_header("X-Content-Type-Options", "nosniff")
        if status == 405:
            self.send_header("Allow", "POST")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        self.reply(405, {"ok": False, "code": "METHOD", "error": "استخدم زر الفحص لإرسال طلب POST."})

    def do_POST(self):
        try:
            require_enabled()
            if self.headers.get("Content-Type", "").split(";")[0].strip().lower() != "application/octet-stream":
                raise ApiError(415, "CONTENT_TYPE", "صيغة بيانات الصورة غير مدعومة.")
            if self.headers.get("X-Tibyan-Research-Consent") != "1":
                raise ApiError(400, "CONSENT", "يجب الموافقة على الاستخدام البحثي وإرسال الصورة المصغرة.")
            try:
                length = int(self.headers.get("Content-Length", ""))
            except ValueError:
                length = -1
            if length != BODY_SIZE:
                raise ApiError(413 if length > BODY_SIZE else 400, "SIZE", "حجم بيانات الصورة غير مطابق.")
            authenticate(self.headers.get("Authorization"))
            raw = self.rfile.read(BODY_SIZE)
            if len(raw) != BODY_SIZE:
                raise ApiError(400, "INCOMPLETE", "بيانات الصورة غير مكتملة.")
            self.reply(200, classify(raw))
        except ApiError as exc:
            self.reply(exc.status, {"ok": False, "code": exc.code, "error": exc.message})
        except Exception as exc:
            # Only the exception type is logged, never credentials, file bytes or user identifiers.
            print("Tibyan skin inference failure:", type(exc).__name__, flush=True)
            self.reply(503, {"ok": False, "code": "MODEL_ERROR", "error": "تعذر تشغيل نموذج الفحص على الخادم. تحقق من ملفات النموذج وإعدادات النشر."})
