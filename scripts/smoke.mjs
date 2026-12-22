// Checks, without credentials, that an MCP client can discover Aidlab OAuth and is asked to authorize.
const endpoint = new URL(process.env.AIDLAB_MCP_URL ?? 'https://my.aidlab.com/mcp')
const REQUEST_TIMEOUT = 15_000

function check(condition, message) {
    if (!condition) throw new Error(message)
}

async function getJson(url) {
    const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    })

    check(response.ok, `Discovery ${url.pathname} returned HTTP ${response.status}`)
    check((response.headers.get('content-type') ?? '').includes('application/json'), `Discovery ${url.pathname} did not return JSON`)

    return response.json()
}

async function main() {
    const resourceMetadataUrl = new URL(`/.well-known/oauth-protected-resource${endpoint.pathname}`, endpoint)
    const resource = await getJson(resourceMetadataUrl)

    check(resource.resource === endpoint.toString(), 'Protected resource metadata does not identify the MCP endpoint')
    check(resource.authorization_servers?.length > 0, 'Protected resource metadata has no authorization server')

    const issuer = new URL(resource.authorization_servers[0])
    const server = await getJson(new URL(`/.well-known/oauth-authorization-server${issuer.pathname.replace(/\/$/, '')}`, issuer))

    check(server.issuer === issuer.toString(), 'Authorization server issuer mismatch')
    for (const name of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint']) {
        check(server[name], `Authorization server metadata has no ${name}`)
    }
    check(server.response_types_supported?.includes('code'), 'Authorization server does not support authorization codes')
    for (const grant of ['authorization_code', 'refresh_token']) {
        check(server.grant_types_supported?.includes(grant), `Authorization server does not support ${grant}`)
    }
    check(server.token_endpoint_auth_methods_supported?.includes('none'), 'Authorization server does not support public MCP clients')
    check(server.code_challenge_methods_supported?.includes('S256'), 'Authorization server does not support S256 PKCE')
    check(server.client_id_metadata_document_supported === true, 'Authorization server does not support Client ID Metadata Documents')
    check(server.scopes_supported?.includes('data:read'), 'Authorization server does not offer data:read')

    const challenge = await fetch(endpoint, {
        method: 'POST',
        headers: { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    })

    check(
        challenge.status === 401 && challenge.headers.get('www-authenticate')?.includes(resourceMetadataUrl.toString()),
        'MCP endpoint did not return the OAuth resource challenge',
    )

    console.log('Aidlab MCP OAuth discovery verified')
}

main().catch(error => {
    console.error(`Aidlab MCP smoke failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
})
