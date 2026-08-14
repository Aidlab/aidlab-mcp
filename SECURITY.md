# Security

Do not disclose vulnerabilities, access tokens, personal health data, or account details in public issues.

Report security problems privately to `security@aidlab.com`. Include the affected endpoint, reproduction steps, impact, and the smallest possible redacted evidence.

The public repository contains only examples and a smoke client. The hosted server remains the security boundary; it accepts only short-lived, resource-bound OAuth tokens and client-side configuration cannot broaden their scopes.

Connecting an AI provider authorizes that provider to process the wellness results requested through MCP. Server-side remote-MCP APIs may also receive the short-lived Aidlab bearer token so they can call the server. Review the provider's privacy, retention, and regional-processing controls before connecting it.

The current public preview is version `1.0.0`. Security fixes are applied to the hosted endpoint and the latest revision of this repository.
