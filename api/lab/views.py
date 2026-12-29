import json
import logging

from django.http import HttpResponse, JsonResponse

from . import state

logger = logging.getLogger("lab")


def healthz(_request):
    return HttpResponse("ok\n", content_type="text/plain")


def readyz(_request):
    if state.is_ready():
        return HttpResponse("ready\n", content_type="text/plain")
    return HttpResponse("not ready\n", content_type="text/plain", status=503)


def api_info(_request):
    return JsonResponse(state.info_payload())


def toggle_ready(_request):
    if _request.method != "POST":
        return HttpResponse("method not allowed\n", status=405, content_type="text/plain")
    ready = state.toggle_ready()
    return JsonResponse({"ready": ready})