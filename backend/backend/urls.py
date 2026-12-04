from django.contrib import admin
from django.urls import include, path

from core.health import health

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/", include("core.urls")),
    path("health/", health),
]
