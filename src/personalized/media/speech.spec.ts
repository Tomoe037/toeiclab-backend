import {
  SpeechProvider,
  buildSilentWav,
  samples,
  concatWavBuffers,
} from './tts.provider';
import { byteRange } from './media.controller';
describe('speech transport', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      TTS_MODEL: 'fixture',
      TTS_VOICES: 'test',
      OPENAI_API_KEY: 'fixture',
    });
  });
  afterEach(() => jest.restoreAllMocks());
  const line = {
    lineId: '1',
    order: 1,
    speaker: 'A',
    text: 'Good morning',
    voice: {
      voiceId: 'test',
      label: 'test',
      gender: 'neutral',
      locale: 'en-US',
    },
  } as const;
  it('retries transient failure once then wraps PCM', async () => {
    const http = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array(48000).fill(1), {
          headers: { 'content-type': 'audio/pcm' },
        }),
      );
    const result = await new SpeechProvider().synthesizeLine(line);
    expect(samples(result.audioBuffer)).toBe(24000);
    expect(http).toHaveBeenCalledTimes(2);
  });
  it.each([429, 400, 200])('rejects empty audio or HTTP %i', async (status) => {
    const http = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, {
        status,
        headers: { 'content-type': 'audio/pcm' },
      }),
    );
    await expect(new SpeechProvider().synthesizeLine(line)).rejects.toThrow();
    expect(http).toHaveBeenCalledTimes(1);
  });
  it('checks header and sample count', () => {
    const wav = buildSilentWav(1);
    expect(samples(concatWavBuffers([wav, wav]))).toBe(48000);
    wav[24] = 0;
    expect(() => samples(wav)).toThrow();
    expect(() => samples(Buffer.alloc(0))).toThrow();
  });
  it('rejects multiple and reversed ranges', () => {
    expect(byteRange('bytes=10-3', 20)).toBeNull();
    expect(byteRange('bytes=0-3,5-7', 20)).toBeNull();
    expect(byteRange('bytes=5-', 20)).toEqual([5, 19]);
  });
});
