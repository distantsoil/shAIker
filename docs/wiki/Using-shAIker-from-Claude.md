# Using shAIker from Claude

shAIker is also an MCP server. Claude Desktop, Claude Code and other MCP clients on your network can use your bar and the drink library.

The address is your shAIker address followed by `/mcp`, for example `http://192.168.1.50:8100/mcp`. It is shown in **Settings** under *Other assistants*.

## Claude Code

```bash
claude mcp add --transport http shaiker http://<address>:8100/mcp
```

## Claude Desktop and others

Add a custom connector (or a remote MCP server) with that address. The transport is Streamable HTTP.

## What it can do

| Tool | What it does |
|---|---|
| `search_drinks` | Search by name, ingredient, family, base or strength |
| `get_drink` | One drink's full spec, and what the bar has or lacks |
| `what_can_i_make` | Drinks the bar can make now, or one bottle away |
| `substitutes` | What can stand in for an ingredient |
| `get_bar`, `add_to_bar` | Read or change the bar |
| `best_next_bottles` | Which purchase opens up the most drinks |
| `list_syrups`, `get_syrup` | House syrup recipes |
| `party_list` | One shopping list for drinks and a guest count |
| `log_made_drink`, `favorite_drink`, `add_drink_to_library` | Keep your records |

Try: "What can I make tonight with what's in the bar?" or "Build a party list for 10 with a Negroni, a Margarita and something zero-proof."

The MCP endpoint has no login, like the rest of shAIker. Keep it on your home network.
