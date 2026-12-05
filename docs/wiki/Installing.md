# Installing

You need a computer that stays on (a mini PC, a NAS, a Raspberry Pi 4 or newer) with Docker and Docker Compose.

```bash
git clone https://github.com/distantsoil/shaiker.git
cd shaiker
docker compose up -d
```

Open `http://<that computer's address>:8100`.

## Settings in docker-compose.yml

| Line | What it does |
|---|---|
| `"8100:8000"` | The first number is the port you open in the browser. Change it if 8100 is taken. |
| `TZ=Etc/UTC` | Your time zone, for example `America/Chicago` or `Europe/London`. Use-by dates follow it. |
| `./data:/data` | Where your data lives. Keep this folder; it is the only thing you need to back up. |

Optional: `LLM_URL`, `LLM_API_KEY` and `LLM_MODEL` set a default model for Ask. Settings in the app override them.

## What is in the data folder

- `state.db`: your bar, party list, history, favorites and settings.
- `user/`: drinks, syrups and photos you added.
- `library/`: the drink library that ships with the app. It is replaced when an update brings a newer one.
- `backups/`: safety copies made before a restore.

## Keep it private

shAIker has no logins. Anyone who can reach the address can change your bar. Run it on your home network, or reach it from outside through a VPN such as Tailscale. Don't put it on the open internet.

## Without Docker

```bash
pip install "mcp>=1.12,<2" uvicorn
SHAIKER_DATA=./data SHAIKER_PORT=8100 python3 app/server.py
```
