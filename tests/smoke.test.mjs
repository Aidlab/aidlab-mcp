import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { afterEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const smokePath = fileURLToPath(new URL('../scripts/smoke.mjs', import.meta.url))
const requiredTools = [
    'aidlab_get_daily_summary',
    'aidlab_list_activities',
    'aidlab_list_heart_rate',
    'aidlab_list_hrv',
    'aidlab_list_sleep',
    'aidlab_list_steps',
]
const openServers = new Set()

afterEach(async () => {
    await Promise.all([...openServers].map(server => new Promise(resolve => server.close(resolve))))
    openServers.clear()
})

function tool(name) {
    return {
        name,
        annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    }
}

async function startServer(toolNames = requiredTools, options = {}) {
    const methods = []
    const protocolHeaders = []
    const requests = []
    const server = createServer(async (request, response) => {
        const address = server.address()

        assert.ok(address && typeof address !== 'string')

        const origin = `http://127.0.0.1:${address.port}`
        const endpoint = `${origin}/mcp`
        const issuer = `${origin}/api/mcp/oauth`

        requests.push(request.url)

        if (request.method === 'GET' && request.url === '/.well-known/oauth-protected-resource/mcp') {
            response.setHeader('Content-Type', 'application/json')
            response.end(JSON.stringify({
                resource: endpoint,
                authorization_servers: [issuer],
                scopes_supported: ['data:read', 'profile:read'],
            }))
            return
        }

        if (request.method === 'GET' && request.url === '/.well-known/oauth-authorization-server/api/mcp/oauth') {
            response.setHeader('Content-Type', 'application/json')
            response.end(JSON.stringify({
                issuer,
                authorization_endpoint: `${origin}/oauth/authorize`,
                token_endpoint: `${origin}/api/oauth/token`,
                registration_endpoint: `${origin}/api/oauth/register`,
                scopes_supported: ['data:read', 'profile:read'],
                response_types_supported: ['code'],
                grant_types_supported: ['authorization_code', 'refresh_token'],
                token_endpoint_auth_methods_supported: ['none'],
                code_challenge_methods_supported: ['S256'],
                client_id_metadata_document_supported: true,
            }))
            return
        }

        if (!request.headers.authorization) {
            response.statusCode = 401
            response.setHeader('WWW-Authenticate', `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`)
            response.end()
            return
        }

        const chunks = []

        for await (const chunk of request) chunks.push(chunk)

        const message = JSON.parse(Buffer.concat(chunks).toString())

        methods.push(message.method)
        protocolHeaders.push(request.headers['mcp-protocol-version'])

        if (message.method === 'initialize') {
            response.setHeader('Content-Type', 'application/json')
            response.end(JSON.stringify({
                jsonrpc: '2.0',
                id: message.id,
                result: {
                    protocolVersion: '2025-11-25',
                    capabilities: { tools: {} },
                    serverInfo: { name: 'aidlab-mcp', version: '1.0.0' },
                },
            }))
            return
        }

        if (message.method === 'notifications/initialized') {
            response.statusCode = 202
            response.end()
            return
        }

        if (options.invalidBody) {
            response.setHeader('Content-Type', 'text/html')
            response.end('<html>not MCP</html>')
            return
        }

        response.setHeader('Content-Type', 'text/event-stream')
        const returnedTools = toolNames.map(name => options.unsafeAnnotations && name === requiredTools[0]
            ? { name, annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true } }
            : tool(name))
        const payload = options.rpcError
            ? { jsonrpc: '2.0', id: message.id, error: { code: -32_603, message: 'mock failure' } }
            : { jsonrpc: '2.0', id: message.id, result: { tools: returnedTools } }

        response.end(`event: message\ndata: ${JSON.stringify(payload)}\n\n`)
    })

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    openServers.add(server)

    const address = server.address()
    assert.ok(address && typeof address !== 'string')

    return { server, methods, protocolHeaders, requests, url: `http://127.0.0.1:${address.port}/mcp` }
}

function runSmoke(url, extraEnvironment = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [smokePath], {
            env: {
                ...process.env,
                AIDLAB_MCP_ALLOW_UNSAFE_URL: 'true',
                AIDLAB_MCP_URL: url,
                AIDLAB_TOKEN: 'test-token',
                ...extraEnvironment,
            },
        })
        let stdout = ''
        let stderr = ''

        child.stdout.on('data', chunk => { stdout += chunk })
        child.stderr.on('data', chunk => { stderr += chunk })
        child.once('error', reject)
        child.once('close', code => resolve({ code, stdout, stderr }))
    })
}

test('verifies OAuth discovery without requiring a token', async () => {
    const mock = await startServer()
    const result = await runSmoke(mock.url, { AIDLAB_TOKEN: '' })

    assert.equal(result.code, 0, result.stderr)
    assert.match(result.stdout, /OAuth discovery verified/)
    assert.deepEqual(mock.methods, [])
    assert.deepEqual(mock.requests, [
        '/.well-known/oauth-protected-resource/mcp',
        '/.well-known/oauth-authorization-server/api/mcp/oauth',
        '/mcp',
    ])
})

test('performs the MCP lifecycle and accepts the exact read-only tool surface', async () => {
    const mock = await startServer([...requiredTools, 'aidlab_get_profile'])
    const result = await runSmoke(mock.url)

    assert.equal(result.code, 0, result.stderr)
    assert.deepEqual(mock.methods, ['initialize', 'notifications/initialized', 'tools/list'])
    assert.deepEqual(mock.protocolHeaders, [undefined, '2025-11-25', '2025-11-25'])
    assert.match(result.stdout, /Aidlab MCP connected: 7 tools/)
})

test('rejects a server that substitutes an Aidlab tool', async () => {
    const mock = await startServer([...requiredTools.slice(1), 'wrong_tool'])
    const result = await runSmoke(mock.url)

    assert.equal(result.code, 1)
    assert.match(result.stderr, /Missing tools: aidlab_get_daily_summary/)
})

test('reports a JSON-RPC error as a failed smoke', async () => {
    const mock = await startServer(requiredTools, { rpcError: true })
    const result = await runSmoke(mock.url)

    assert.equal(result.code, 1)
    assert.match(result.stderr, /JSON-RPC -32603: mock failure/)
})

test('rejects tools that are not declared read-only and idempotent', async () => {
    const mock = await startServer(requiredTools, { unsafeAnnotations: true })
    const result = await runSmoke(mock.url)

    assert.equal(result.code, 1)
    assert.match(result.stderr, /Unsafe annotations for aidlab_get_daily_summary/)
})

test('rejects a non-MCP response without printing its body', async () => {
    const mock = await startServer(requiredTools, { invalidBody: true })
    const result = await runSmoke(mock.url)

    assert.equal(result.code, 1)
    assert.match(result.stderr, /Unexpected content type: text\/html/)
    assert.doesNotMatch(result.stderr, /not MCP/)
})

test('refuses an endpoint override unless unsafe test mode is explicit', async () => {
    const mock = await startServer(requiredTools)
    const result = await runSmoke(mock.url, { AIDLAB_MCP_ALLOW_UNSAFE_URL: '' })

    assert.equal(result.code, 1)
    assert.match(result.stderr, /Refusing to send AIDLAB_TOKEN/)
    assert.deepEqual(mock.methods, [])
})
