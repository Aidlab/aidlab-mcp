# Security

Do not disclose vulnerabilities, access tokens, personal health data, or account details in public issues.

Report security problems privately to `security@aidlab.com`. Include the affected endpoint, reproduction steps, impact, and the smallest possible redacted evidence.

The public repository contains only examples and a smoke test. The hosted server remains the security boundary; it accepts only short-lived, resource-bound OAuth tokens and client-side configuration cannot broaden their scopes.

Connecting an AI provider authorizes that provider to process the wellness results requested through MCP. With `data:write` it can also log entries and delete the ones it logged; it cannot change or delete device or app data. Server-side remote-MCP APIs may also receive the short-lived Aidlab bearer token so they can call the server. Review the provider's privacy, retention, and regional-processing controls before connecting it.

Security fixes are applied to the hosted endpoint and the latest revision of this repository.
