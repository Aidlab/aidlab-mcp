# Aidlab MCP

Connect your Aidlab data to AI tools through the Model Context Protocol.

```text
https://my.aidlab.com/mcp
```

Ask about your sleep, heart rate, HRV, activity and body measurements. If you allow it, your assistant can also log what you tell it: a weight, a blood pressure reading, a coffee, 30 push-ups or a yoga session.

The [guide](https://www.aidlab.com/developer/docs/mcp) covers the tools, example questions and what you share. This repository holds client configuration examples and a smoke test.

## Connect

Add the URL to your AI client. It opens Aidlab sign-in and consent, and stores the credentials itself. You don't need an API key, an OAuth client or an invite.

- **Claude, ChatGPT:** add the URL as a custom connector.
- **Claude Code:** `claude mcp add --transport http aidlab https://my.aidlab.com/mcp`, then authenticate with `/mcp`. For a project, copy [`examples/claude-code.mcp.json`](examples/claude-code.mcp.json).
- **Codex CLI:** `codex mcp add aidlab --url https://my.aidlab.com/mcp`, or use [`examples/codex-config.toml`](examples/codex-config.toml).
- **OpenAI Responses API:** [`examples/openai-responses.mjs`](examples/openai-responses.mjs), for server-side integrations that already manage OAuth tokens. Run `npm install openai` and set `OPENAI_API_KEY` and `AIDLAB_TOKEN`.

## Access

| Scope | Allows |
| --- | --- |
| `data:read` | Reading your recorded data. Required. |
| `profile:read` | Reading your language and timezone. |
| `data:write` | Logging entries you state, and deleting entries logged this way. It never changes or deletes device or app data. |

You choose on the consent page whether to allow writing.

- Access tokens last one hour, work only with this endpoint and only for the person who approved them. Tools take no user identifier.
- Results leave out your identity, contact details, billing and raw signals such as ECG.
- The AI provider you connect receives the data it requests and a token to request it. Review how it handles data first.
- Results are wellness data, not a diagnosis or treatment advice.

Report vulnerabilities as described in [`SECURITY.md`](SECURITY.md). See also Aidlab's [Privacy Policy](https://www.aidlab.com/privacy_policy) and [Terms](https://www.aidlab.com/terms).

## Smoke test

```bash
npm run smoke
```

It checks OAuth discovery and the authorization challenge on the live endpoint, without credentials.

## License

The examples and smoke test are MIT licensed. The hosted Aidlab service is proprietary and governed by Aidlab's terms.
