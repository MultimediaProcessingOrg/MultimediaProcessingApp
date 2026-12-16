from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import JobViewSet, OperationHistoryViewSet, SourceFileViewSet

router = DefaultRouter()
router.register(r"files", SourceFileViewSet, basename="sourcefile")
router.register(r"jobs", JobViewSet, basename="job")
router.register(r"history", OperationHistoryViewSet, basename="history")

urlpatterns = [
    path("", include(router.urls)),
]
