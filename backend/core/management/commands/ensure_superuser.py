import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

class Command(BaseCommand):
    help = "Tworzy superusera z env DJANGO_SUPERUSER_USERNAME/EMAIL/PASSWORD."

    def handle(self, *args, **options):
        username = os.environ.get("DJANGO_SUPERUSER_USERNAME")
        email = os.environ.get("DJANGO_SUPERUSER_EMAIL", "")
        password = os.environ.get("DJANGO_SUPERUSER_PASSWORD")

        if not username or not password:
            self.stdout.write(
                self.style.WARNING(
                    "Pominięto: brak DJANGO_SUPERUSER_USERNAME lub DJANGO_SUPERUSER_PASSWORD."
                )
            )
            return

        User = get_user_model()
        user, created = User.objects.get_or_create(
            username=username,
            defaults={"email": email, "role": "ADMIN", "is_staff": True, "is_superuser": True},
        )
        user.email = email or user.email
        user.role = "ADMIN"
        user.is_staff = True
        user.is_superuser = True
        user.set_password(password)
        user.save()

        action = "utworzono" if created else "zaktualizowano"
        self.stdout.write(self.style.SUCCESS(f"Superuser '{username}' {action}."))
