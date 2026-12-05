# Backups

Open **Settings** (the gear), then **Backup & restore**.

- **Download a backup** saves your bar, party list, history, favorites, settings and the drinks and syrups you added, as one small zip file.
- **Backup with photos** also includes photos you uploaded for your own drinks.

The API key for Ask is never put in a backup. The built-in drink library isn't either; it comes with the app.

## Bringing one back

1. In **Settings**, under **Restore**, choose the zip file.
2. shAIker shows what is inside and asks before it replaces anything.
3. Tap **Restore**.

A copy of the data you had is saved first in `data/backups/`, so a restore can itself be undone.

## Backing up the folder instead

Everything lives in the `data` folder next to `docker-compose.yml`. Copying that folder while shAIker is stopped is a complete backup.
