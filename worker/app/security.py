import os

def verify_token(token):
    expected = os.environ.get("INTERNAL_SHARED_TOKEN", "")
    return token is not None and token == expected
