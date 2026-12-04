from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import SourceFileViewSet

router = DefaultRouter()
router.register("files", SourceFileViewSet, basename="sourcefile")

app_name = "core"
urlpatterns = [path("", include(router.urls))]
