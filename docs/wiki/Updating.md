# Updating

```bash
cd shaiker
git pull
docker compose up -d --build
```

Your data is in the `data` folder and is not touched by an update.

- Your bar, party list, history, favorites and settings stay as they are.
- Drinks and syrups you added stay as they are.
- The drink library is refreshed if the new version ships a newer one. If you installed your own library with `tools/import_data.py --data`, it is left alone.

Take a [backup](Backups) first if you want to be careful. It takes a few seconds.
