import { ConfigService } from '@nestjs/config';
import { ContentLlmProvider } from './content-llm.provider';
import type { GenerationInput } from './content.types';

describe('ContentLlmProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('requests structured Responses output and decodes the upstream JSON', async () => {
    const input: GenerationInput = {
      activityType: 'reading',
      count: 1,
      topic: 'Workplace scheduling',
      currentLevel: 'Intermediate',
      difficulty: 'medium',
      targetParts: [7],
      words: [{ id: '1', term: 'reschedule', meaning: null, role: 'target' }],
      sources: [],
    };
    const generated = { items: [{ title: 'Mock output' }] };
    const transport = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'completed',
          output: [
            {
              type: 'message',
              content: [
                { type: 'output_text', text: JSON.stringify(generated) },
              ],
            },
          ],
        }),
      ),
    );
    const provider = new ContentLlmProvider(
      new ConfigService({
        OPENAI_API_KEY: 'fixture-key',
        OPENAI_MODEL: 'fixture-model',
      }),
    );

    await expect(provider.generate(input)).resolves.toEqual({
      output: generated,
      isMockContent: false,
    });
    const [url, options] = transport.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(options?.method).toBe('POST');
    if (typeof options?.body !== 'string') {
      throw new Error('Expected a JSON request body.');
    }
    const body: unknown = JSON.parse(options.body);
    expect(body).toMatchObject({
      model: 'fixture-model',
      store: false,
      input: JSON.stringify(input),
      text: { format: { type: 'json_schema', strict: true } },
    });
  });
});
