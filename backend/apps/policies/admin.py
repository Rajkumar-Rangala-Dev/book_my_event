from django.contrib import admin

from .models import DEFAULTS, PolicyConfig


@admin.register(PolicyConfig)
class PolicyConfigAdmin(admin.ModelAdmin):
    list_display = ("key", "value", "default", "description", "updated_at")
    search_fields = ("key",)

    @admin.display(description="Default")
    def default(self, obj):
        return DEFAULTS[obj.key][1]
