const PROTOCOL_VERSION = '2025-11-25'
const PRODUCTION_ENDPOINT = 'https://my.aidlab.com/mcp'
const REQUIRED_TOOLS = [
    'aidlab_get_daily_summary',
    'aidlab_list_activities',
    'aidlab_list_heart_rate',
    'aidlab_list_hrv',
    'aidlab_list_sleep',
    'aidlab_list_steps',
]
const OPTIONAL_TOOLS = ['aidlab_get_profile']

const endpoint = process.env.AIDLAB_MCP_URL ?? PRODUCTION_ENDPOINT
const token = process.env.AIDLAB_TOKEN

function validateEndpoint() {
    let parsedEndpoint

    try {
        parsedEndpoint = new URL(endpoint)
    } catch {
        throw new Error('AIDLAB_MCP_URL must be a valid URL')
    }

    if (endpoint !== PRODUCTION_ENDPOINT && process.env.AIDLAB_MCP_ALLOW_UNSAFE_URL !== 'true') {
        throw new Error(`Refusing to send AIDLAB_TOKEN outside ${PRODUCTION_ENDPOINT}`)
    }

    if (parsedEndpoint.username || parsedEndpoint.password || parsedEndpoint.hash) {
        throw new Error('AIDLAB_MCP_URL must not contain credentials or a URL fragment')
    }

    return parsedEndpoint
}

async function getJson(url) {
    const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
    })

    if (!response.ok) throw new Error(`Discovery ${url.pathname} returned HTTP ${response.status}`)
    if (!(response.headers.get('content-type') ?? '').includes('application/json')) {
        throw new Error(`Discovery ${url.pathname} did not return JSON`)
    }

    return response.json()
}

function getAuthorizationMetadataUrl(issuer) {
    if (issuer.search || issuer.hash) {
        throw new Error('Authorization server issuer must not contain a query or fragment')
    }

    const issuerPath = issuer.pathname === '/' ? '' : issuer.pathname.replace(/\/$/, '')

    return new URL(`/.well-known/oauth-authorization-server${issuerPath}`, issuer.origin)
}

async function verifyOAuthDiscovery(parsedEndpoint) {
    const resourceMetadataUrl = new URL(`/.well-known/oauth-protected-resource${parsedEndpoint.pathname}`, parsedEndpoint)
    const resourceMetadata = await getJson(resourceMetadataUrl)

    if (resourceMetadata.resource !== parsedEndpoint.toString()) {
        throw new Error('Protected resource metadata does not identify the MCP endpoint')
    }
    if (!Array.isArray(resourceMetadata.authorization_servers) || resourceMetadata.authorization_servers.length === 0) {
        throw new Error('Protected resource metadata has no authorization server')
    }

    const issuer = new URL(resourceMetadata.authorization_servers[0])
    const authorizationMetadata = await getJson(getAuthorizationMetadataUrl(issuer))

    if (authorizationMetadata.issuer !== issuer.toString()) throw new Error('Authorization server issuer mismatch')
    if (!authorizationMetadata.authorization_endpoint
        || !authorizationMetadata.token_endpoint
        || !authorizationMetadata.registration_endpoint) {
        throw new Error('Authorization server metadata is incomplete')
    }
    if (!authorizationMetadata.response_types_supported?.includes('code')) {
        throw new Error('Authorization server does not support authorization code responses')
    }
    if (!authorizationMetadata.grant_types_supported?.includes('authorization_code')
        || !authorizationMetadata.grant_types_supported?.includes('refresh_token')) {
        throw new Error('Authorization server does not support the required OAuth grants')
    }
    if (!authorizationMetadata.token_endpoint_auth_methods_supported?.includes('none')) {
        throw new Error('Authorization server does not support public MCP clients')
    }
    if (!authorizationMetadata.code_challenge_methods_supported?.includes('S256')) {
        throw new Error('Authorization server does not require S256 PKCE')
    }
    if (authorizationMetadata.client_id_metadata_document_supported !== true) {
        throw new Error('Authorization server does not support Client ID Metadata Documents')
    }

    const expectedScopes = ['data:read', 'profile:read']
    const advertisedScopes = [...(authorizationMetadata.scopes_supported ?? [])].sort()

    if (JSON.stringify(advertisedScopes) !== JSON.stringify(expectedScopes)) {
        throw new Error('Authorization server does not advertise the exact MCP scopes')
    }

    const challengeResponse = await fetch(parsedEndpoint, {
        method: 'POST',
        headers: {
            Accept: 'application/json, text/event-stream',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        signal: AbortSignal.timeout(15_000),
    })
    const challenge = challengeResponse.headers.get('www-authenticate') ?? ''

    if (challengeResponse.status !== 401 || !challenge.includes(resourceMetadataUrl.toString())) {
        throw new Error('MCP endpoint did not return the OAuth resource challenge')
    }

    console.log('Aidlab MCP OAuth discovery verified')
}

function parseMessage(body, contentType) {
    if (body.trim().length === 0) return undefined

    try {
        if (contentType.includes('text/event-stream')) {
            const messages = body
                .split(/\r?\n\r?\n/)
                .map(event => event
                    .split(/\r?\n/)
                    .filter(line => line.startsWith('data:'))
                    .map(line => line.slice(5).trimStart())
                    .join('\n'))
                .filter(Boolean)
                .map(data => JSON.parse(data))

            return messages.at(-1)
        }

        if (!contentType.includes('application/json')) {
            throw new Error(`Unexpected content type: ${contentType || 'missing'}`)
        }

        return JSON.parse(body)
    } catch (error) {
        throw new Error(`Invalid MCP response: ${error instanceof Error ? error.message : String(error)}`)
    }
}

async function post(message, initialized = false) {
    const headers = {
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
    }

    if (initialized) headers['MCP-Protocol-Version'] = PROTOCOL_VERSION

    const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(15_000),
    })
    const body = await response.text()

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
    }

    const parsed = parseMessage(body, response.headers.get('content-type') ?? '')

    if (parsed?.error) {
        throw new Error(`JSON-RPC ${parsed.error.code}: ${parsed.error.message}`)
    }

    return parsed
}

function verifyTools(message) {
    const tools = message?.result?.tools

    if (!Array.isArray(tools)) throw new Error('tools/list did not return a tools array')

    const toolNames = tools.map(tool => tool.name).sort()
    const allowedTools = new Set([...REQUIRED_TOOLS, ...OPTIONAL_TOOLS])
    const missingTools = REQUIRED_TOOLS.filter(name => !toolNames.includes(name))
    const unexpectedTools = toolNames.filter(name => !allowedTools.has(name))

    if (missingTools.length > 0) throw new Error(`Missing tools: ${missingTools.join(', ')}`)
    if (unexpectedTools.length > 0) throw new Error(`Unexpected tools: ${unexpectedTools.join(', ')}`)
    if (new Set(toolNames).size !== toolNames.length) throw new Error('Duplicate tool names returned')

    for (const tool of tools) {
        if (tool.annotations?.readOnlyHint !== true
            || tool.annotations?.idempotentHint !== true
            || tool.annotations?.openWorldHint !== false) {
            throw new Error(`Unsafe annotations for ${tool.name}`)
        }
    }

    return toolNames
}

async function main() {
    const parsedEndpoint = validateEndpoint()

    await verifyOAuthDiscovery(parsedEndpoint)

    if (!token) return

    const initialization = await post({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: {},
            clientInfo: { name: 'aidlab-mcp-smoke', version: '1.0.0' },
        },
    })

    if (initialization?.result?.protocolVersion !== PROTOCOL_VERSION) {
        throw new Error(`Server did not negotiate MCP ${PROTOCOL_VERSION}`)
    }
    if (initialization.result.serverInfo?.name !== 'aidlab-mcp') {
        throw new Error('Connected server is not Aidlab MCP')
    }

    await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, true)
    const toolNames = verifyTools(await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, true))

    console.log(`Aidlab MCP connected: ${toolNames.length} tools`)
    for (const name of toolNames) console.log(`- ${name}`)
}

main().catch(error => {
    console.error(`Aidlab MCP smoke failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
})
