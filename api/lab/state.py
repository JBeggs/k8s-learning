import logging
import os
import socket
from datetime import datetime, timezone

logger = logging.getLogger("lab")

_request_count = 0
_is_ready = True


def pod_name() -> str:
    return os.environ.get("POD_NAME") or socket.gethostname()


def node_name() -> str:
    return os.environ.get("NODE_NAME", "")


def app_version() -> str:
    return os.environ.get("APP_VERSION", "dev")


def api_message() -> str:
    return os.environ.get(
        "API_MESSAGE",
        "Hello from the Django API — pod-to-pod over Service DNS!",
    )


def is_ready() -> bool:
    return _is_ready


def set_ready(value: bool) -> None:
    global _is_ready
    _is_ready = value
    logger.info("readiness changed ready=%s pod=%s", value, pod_name())


def toggle_ready() -> bool:
    set_ready(not _is_ready)
    return _is_ready


def increment_and_get_request_count() -> int:
    global _request_count
    _request_count += 1
    return _request_count


def server_time_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def info_payload() -> dict:
    count = increment_and_get_request_count()
    logger.info(
        "api/info served request_count=%s pod=%s",
        count,
        pod_name(),
    )
    return {
        "pod_name": pod_name(),
        "node_name": node_name() or "(not set — run in Kubernetes for NODE_NAME)",
        "app_version": app_version(),
        "request_count": count,
        "server_time": server_time_iso(),
        "message": api_message(),
    }