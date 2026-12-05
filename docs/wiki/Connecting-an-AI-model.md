# Connecting an AI model

Ask is optional. Everything else in shAIker works without it. Ask answers questions from your own bar and drink library, using a model you run or pay for.

Open **Settings**, then **Ask: AI model server**.

| Server | Request type | Address |
|---|---|---|
| Ollama | OpenAI-compatible | `http://localhost:11434/v1` |
| LM Studio | OpenAI-compatible | `http://localhost:1234/v1` |
| OpenRouter | OpenAI-compatible | `https://openrouter.ai/api/v1` |
| Claude API | Anthropic | `https://api.anthropic.com/v1` |

1. Pick the request type and enter the address.
2. Paste an API key if the server needs one.
3. Tap **Test connection**, then pick a model.

## Tips

- Use a model that supports **tool calling**. Ask looks things up in your bar with tools.
- If shAIker runs in Docker and the model runs on the same computer, `localhost` means the container. Use `http://host.docker.internal:11434/v1`, or the computer's network address.
- Ask only talks to the server you set. Nothing else leaves your network.
- Specs come from the library. If a drink isn't in it, Ask says so.
