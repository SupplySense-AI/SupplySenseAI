"""Pytest fixtures providing an isolated SQLite test DB and zero-socket ASGI TestClient."""

import asyncio
import os
import sys
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlencode
import httpx
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DB_PATH = BACKEND_DIR / "test_supplysense.db"
os.environ["TESTING"] = "1"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"

from database import Base, get_db  # noqa: E402
from main import app  # noqa: E402
from seed import seed_database  # noqa: E402


class DirectASGITestClient:
    """Drives FastAPI ASGI endpoints directly via httpx.Request without opening loopback sockets."""

    def __init__(self, asgi_app):
        self.app = asgi_app

    def request(self, method: str, url: str, *, json=None, files=None, headers=None, params=None) -> httpx.Response:
        full_url = f"http://testserver{url}"
        if params:
            sep = "&" if "?" in full_url else "?"
            full_url = f"{full_url}{sep}{urlencode(params)}"

        req = httpx.Request(method, full_url, json=json, files=files, headers=headers)
        body = req.read()
        raw_headers = [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in req.headers.items()]

        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method.upper(),
            "scheme": "http",
            "path": req.url.path,
            "raw_path": req.url.raw_path.split(b"?")[0],
            "query_string": req.url.query,
            "root_path": "",
            "headers": raw_headers,
            "client": ("127.0.0.1", 50000),
            "server": ("testserver", 80),
        }

        state = {"status": 500, "headers": [], "body": bytearray()}
        body_sent = False

        async def receive():
            nonlocal body_sent
            if not body_sent:
                body_sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(message):
            if message["type"] == "http.response.start":
                state["status"] = message["status"]
                state["headers"] = message.get("headers", [])
            elif message["type"] == "http.response.body":
                state["body"].extend(message.get("body", b""))

        async def run_asgi():
            await self.app(scope, receive, send)

        # Use a bare coroutine runner when no event loop pipe is needed
        coro = run_asgi()
        try:
            while True:
                coro.send(None)
        except StopIteration:
            pass
        except RuntimeError:
            loop = asyncio.new_event_loop()
            try:
                loop.run_until_complete(run_asgi())
            finally:
                loop.close()

        resp_headers = [(k.decode("latin-1"), v.decode("latin-1")) for k, v in state["headers"]]
        return httpx.Response(status_code=state["status"], headers=resp_headers, content=bytes(state["body"]))

    def get(self, url: str, **kwargs):
        return self.request("GET", url, **kwargs)

    def post(self, url: str, **kwargs):
        return self.request("POST", url, **kwargs)

    def put(self, url: str, **kwargs):
        return self.request("PUT", url, **kwargs)

    def patch(self, url: str, **kwargs):
        return self.request("PATCH", url, **kwargs)

    def delete(self, url: str, **kwargs):
        return self.request("DELETE", url, **kwargs)


@pytest.fixture()
def client():
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()

    engine = create_engine(
        f"sqlite:///{TEST_DB_PATH.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    seed_database(db)
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    yield DirectASGITestClient(app)
    app.dependency_overrides.clear()
    engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()


@pytest.fixture()
def login_headers(client):
    def _login(email: str, password: str = "Password@123") -> dict[str, str]:
        res = client.post("/api/auth/login", json={"email": email, "password": password})
        assert res.status_code == 200, res.text
        token = res.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    return _login
