from __future__ import annotations

from rest_framework.views import exception_handler

def custom_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return response

    data = response.data
    if isinstance(data, dict) and "detail" in data:
        return response
    if isinstance(data, dict):
        response.data = {"errors": data}
    elif isinstance(data, list):
        response.data = {"errors": {"non_field_errors": data}}
    return response
