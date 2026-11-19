from django.contrib.postgres.operations import BtreeGistExtension
from django.db import migrations


class Migration(migrations.Migration):
    """btree_gist is required for the exclusion constraint that prevents double booking."""

    initial = True
    dependencies: list = []
    operations = [BtreeGistExtension()]
