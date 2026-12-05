<p align="center">
  <img src="app/web/favicon.svg" width="76" alt="">
</p>

<h1 align="center">shAIker</h1>

<p align="center">
  <strong>A home bar that knows what's on your shelf.</strong><br>
  Cocktails ranked by what you can make, smart swaps, house syrups and one party shopping list.<br>
  Self-hosted. Runs in Docker. Your data stays with you.
</p>

<p align="center">
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-PolyForm%20Noncommercial-0E5A64" alt="License: PolyForm Noncommercial"></a>
  <img src="https://img.shields.io/badge/docker-ready-0E5A64" alt="Docker ready">
  <img src="https://img.shields.io/badge/version-0.1-0E5A64" alt="Version 0.1">
  <a href="https://ko-fi.com/distantsoil"><img src="https://img.shields.io/badge/support-Ko--fi-D98E1F" alt="Support on Ko-fi"></a>
</p>

![Cocktails ranked by what the bar can make](docs/screenshots/cocktails.png)

## What it does

- **Knows your bar.** Tell it which bottles you own. Every drink is ranked: can make now, make with a swap, one bottle away.
- **Finds the swap.** "No Cointreau? Use your triple sec: slightly sweeter." Brand names, spellings and typos are understood.
- **Scales and batches.** 1, 2, 4 or 8 drinks in oz, ml or cl, or a party batch with the dilution water already added.
- **Plans the party.** Pick drinks and a guest count for one list: bottles you lack, limes counted from the juice, ice.
- **Makes its own syrups.** House recipes with use-by dates, and warnings when the vermouth has been open too long.
- **Draws every drink.** No photo? shAIker draws the right glass, in the drink's color, with its ice and garnish.
- **Optional AI.** Point Ask at your own model (Ollama, LM Studio, the Claude API), or use it from Claude over MCP.

## Quick start

You need Docker with Compose.

```bash
git clone https://github.com/distantsoil/shaiker.git
cd shaiker
docker compose up -d
```

Open **http://localhost:8100** (or your server's address on port 8100). Then stock your shelf under **Bar**: tap the quick-add chips for the bottles you own.

> [!WARNING]
> shAIker has no logins. Run it on your home network or behind a VPN such as Tailscale. Don't expose it to the internet.

> [!TIP]
> On a phone, open shAIker in the browser and choose **Add to Home Screen**. It then opens like an app.

> [!IMPORTANT]
> **Enjoy alcohol responsibly.** See [Responsibility.org](https://www.responsibility.org/drink-responsibly/) for practical tips. The library includes zero-proof drinks: filter by **Zero-proof** on the Cocktails page.
> If you feel you may have a problem with drinking, help is available from [Alcoholics Anonymous](https://www.aa.org) or, in the US, the free, confidential SAMHSA National Helpline at 1-800-662-4357 (24/7).

## A closer look

| A drink, with your swaps | Your bar |
|---|---|
| ![A drink page showing a substitute from the bar](docs/screenshots/drink.png) | ![The bar with shelf, fridge and use-by dates](docs/screenshots/bar.png) |
| **One list for the party** | **Make it, step by step** |
| ![The party list with a combined shopping list](docs/screenshots/party.png) | ![Step mode on a phone](docs/screenshots/make.png) |

<sub>Screenshots use an invented home bar. Make your own with `python3 tools/make_demo.py demo-data`.</sub>

## Guides

Short how-tos live in the [wiki](https://github.com/distantsoil/shaiker/wiki):

| | |
|---|---|
| [Installing](https://github.com/distantsoil/shaiker/wiki/Installing) | Docker, ports, time zone and where data lives |
| [Updating](https://github.com/distantsoil/shaiker/wiki/Updating) | Getting a new version without losing anything |
| [Backups](https://github.com/distantsoil/shaiker/wiki/Backups) | Download a copy, bring one back |
| [Stocking your bar](https://github.com/distantsoil/shaiker/wiki/Stocking-your-bar) | Shelf, fridge, opened dates and typos |
| [Substitutes](https://github.com/distantsoil/shaiker/wiki/Substitutes) | How swaps are chosen and shown |
| [Connecting an AI model](https://github.com/distantsoil/shaiker/wiki/Connecting-an-AI-model) | Ask with Ollama, LM Studio or Claude |
| [Using shAIker from Claude](https://github.com/distantsoil/shaiker/wiki/Using-shAIker-from-Claude) | The MCP connector |

Everything is also explained inside the app under **Help** (the **?** at the top).

## Support

shAIker is free for home use. If it saves you a bottle or two, you can help keep it going:

[Ko-fi](https://ko-fi.com/distantsoil) · [GitHub Sponsors](https://github.com/sponsors/distantsoil) · [Stripe](https://donate.stripe.com/00wfZg3Hhgk3bV5eFw3Je00)

Found a bug or want a feature? [Open an issue](https://github.com/distantsoil/shaiker/issues).

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). Free for personal, household, hobby, research and nonprofit use. Not for commercial use. For a commercial license, open an issue.

Photos are credited in [ATTRIBUTION.md](app/data-seed/ATTRIBUTION.md) and keep their own licenses. Brand names belong to their owners.

<sub>© 2026 M Crowle-Groves. Built with AI assistance.</sub>
