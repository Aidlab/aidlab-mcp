import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const smokePath = fileURLToPath(new URL('../scripts/smoke.mjs', import.meta.url))

async function runSmoke(t, { authorizationServer = {}, challengeStatus = 401 } = {}) {
    const server = createServer((request, response) => {
        const origin = `http://127.0.0.1:${server.address().port}`
        const json = body => response.setHeader('Content-Type', 'application/json').end(JSON.stringify(body))

        if (request.url === '/.well-known/oauth-protected-resource/mcp') {
            return json({ resource: `${origin}/mcp`, authorization_servers: [`${origin}/api/mcp/oauth`] })
        }
        if (request.url === '/.well-known/oauth-authorization-server/api/mcp/oauth') {
            return json({
                issuer: `${origin}/api/mcp/oauth`,
                authorization_endpoint: `${origin}/oauth/authorize`,
                token_endpoint: `${origin}/api/oauth/token`,
                registration_endpoint: `${origin}/api/oauth/register`,
                scopes_supported: ['data:read', 'profile:read', 'data:write'],
                response_types_supported: ['code'],
                grant_types_supported: ['authorization_code', 'refresh_token'],
                token_endpoint_auth_methods_supported: ['none'],
                code_challenge_methods_supported: ['S256'],
                client_id_metadata_document_supported: true,
                ...authorizationServer,
            })
        }

        response.statusCode = challengeStatus
        response.setHeader('WWW-Authenticate', `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`)
        response.end()
    })

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())

    const child = spawn(process.execPath, [smokePath], {
        env: { ...process.env, AIDLAB_MCP_URL: `http://127.0.0.1:${server.address().port}/mcp` },
    })
    let output = ''

    child.stdout.on('data', chunk => { output += chunk })
    child.stderr.on('data', chunk => { output += chunk })

    return new Promise((resolve, reject) => {
        child.once('error', reject)
        child.once('close', code => resolve({ code, output }))
    })
}

test('verifies OAuth discovery and the authorization challenge', async t => {
    const { code, output } = await runSmoke(t)

    assert.equal(code, 0, output)
    assert.match(output, /OAuth discovery verified/)
})

test('fails when PKCE is not supported', async t => {
    const { code, output } = await runSmoke(t, { authorizationServer: { code_challenge_methods_supported: [] } })

    assert.equal(code, 1)
    assert.match(output, /S256 PKCE/)
})

test('fails when the endpoint answers without authorization', async t => {
    const { code, output } = await runSmoke(t, { challengeStatus: 200 })

    assert.equal(code, 1)
    assert.match(output, /OAuth resource challenge/)
})
