import OpenAI from 'openai'

const aidlabToken = process.env.AIDLAB_TOKEN
const openAiApiKey = process.env.OPENAI_API_KEY

if (!aidlabToken) {
    throw new Error('AIDLAB_TOKEN is required')
}
if (!openAiApiKey) {
    throw new Error('OPENAI_API_KEY is required')
}

const client = new OpenAI()
const response = await client.responses.create({
    model: process.env.OPENAI_MODEL ?? 'gpt-5.6',
    input: 'Summarize my available wellness data for the last seven days. Mention missing data.',
    tools: [{
        type: 'mcp',
        server_label: 'aidlab',
        server_url: 'https://my.aidlab.com/mcp',
        authorization: aidlabToken,
        require_approval: 'always',
    }],
})

console.log(response.output_text)
