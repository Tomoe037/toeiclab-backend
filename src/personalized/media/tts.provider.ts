import {
  BadGatewayException,
  ServiceUnavailableException,
  Injectable,
} from '@nestjs/common';
import type {
  TtsProvider,
  TtsSegmentInput,
  TtsSegmentResult,
} from './media.types';

export const TTS_PROVIDER = Symbol('TTS_PROVIDER');

const SAMPLE_RATE = 24000;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;
const BYTES_PER_SAMPLE = BITS_PER_SAMPLE / 8;

export function buildSilentWav(durationSec: number): Buffer {
  const safeDuration = Math.max(0.2, durationSec);
  const numSamples = Math.round(SAMPLE_RATE * safeDuration);
  const dataSize = numSamples * CHANNELS * BYTES_PER_SAMPLE;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE, 28);
  header.writeUInt16LE(CHANNELS * BYTES_PER_SAMPLE, 32);
  header.writeUInt16LE(BITS_PER_SAMPLE, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, Buffer.alloc(dataSize)]);
}

export function concatWavBuffers(buffers: Buffer[]): Buffer {
  if (!buffers.length) throw new BadGatewayException('Empty audio');
  const pcmChunks = buffers.map((buf) => {
    samples(buf);
    return buf.subarray(44);
  });
  const totalDataSize = pcmChunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + totalDataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE, 28);
  header.writeUInt16LE(CHANNELS * BYTES_PER_SAMPLE, 32);
  header.writeUInt16LE(BITS_PER_SAMPLE, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(totalDataSize, 40);

  return Buffer.concat([header, ...pcmChunks]);
}

@Injectable()
export class MockTtsProvider implements TtsProvider {
  readonly name = 'mock-tts';
  readonly isMock = true;

  async synthesizeLine(
    input: TtsSegmentInput,
    signal?: AbortSignal,
  ): Promise<TtsSegmentResult> {
    if (signal?.aborted) {
      throw new Error('TTS synthesis aborted');
    }

    const words = input.text
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0).length;
    // Estimate ~2.5 words/sec, minimum 0.8s per line
    const durationSec = Number(Math.max(0.8, words / 2.5).toFixed(2));
    const audioBuffer = buildSilentWav(durationSec);

    return Promise.resolve({
      lineId: input.lineId,
      order: input.order,
      speaker: input.speaker,
      voiceId: input.voice.voiceId,
      audioBuffer,
      mimeType: 'audio/wav',
      durationSec,
      isMock: true,
      // Mock durations are estimated, NEVER marked as verified.
      timestampSource: 'estimated',
    });
  }
}

export function samples(buf: Buffer) {
  const n = buf.length - 44;
  if (n < 48 || n % 2 || !buf.subarray(0, 44).equals(header(n)))
    throw new BadGatewayException('Invalid PCM WAV');
  return n / 2;
}
function header(bytes: number) {
  const h = buildSilentWav(0.2).subarray(0, 44);
  h.writeUInt32LE(bytes + 36, 4);
  h.writeUInt32LE(bytes, 40);
  return h;
}

export class SpeechProvider implements TtsProvider {
  readonly name = 'openai';
  readonly isMock = false;
  readonly model = process.env.TTS_MODEL?.trim();
  readonly voices = [
    ...new Set(
      process.env.TTS_VOICES?.split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
  async synthesizeLine(
    input: TtsSegmentInput,
    signal?: AbortSignal,
  ): Promise<TtsSegmentResult> {
    const key = process.env.OPENAI_API_KEY;
    if (!key || !this.model || !this.voices.includes(input.voice.voiceId))
      throw new ServiceUnavailableException('TTS_CONFIGURATION');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          signal,
          redirect: 'error',
          headers: {
            Authorization: 'Bearer ' + key,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: this.model,
            voice: input.voice.voiceId,
            input: input.text,
            response_format: 'pcm',
          }),
        });
        if (!res.ok) {
          await res.body?.cancel();
          if (res.status === 429)
            throw new ServiceUnavailableException('TTS_RATE_LIMIT');
          if (res.status >= 500 && !attempt) continue;
          throw new BadGatewayException('TTS_PROVIDER');
        }
        if (
          !/^audio\/pcm|^application\/octet-stream/i.test(
            res.headers.get('content-type') ?? '',
          )
        )
          throw new BadGatewayException('TTS_FORMAT');
        const pcm = Buffer.from(await res.arrayBuffer());
        if (
          pcm.length < 48 ||
          pcm.length % 2 ||
          pcm.length > 5760000 ||
          !pcm.some(Boolean)
        )
          throw new BadGatewayException('TTS_INVALID_AUDIO');
        return {
          lineId: input.lineId,
          order: input.order,
          speaker: input.speaker,
          voiceId: input.voice.voiceId,
          audioBuffer: Buffer.concat([header(pcm.length), pcm]),
          mimeType: 'audio/wav',
          durationSec: pcm.length / 48000,
          isMock: false,
          timestampSource: 'verified',
        };
      } catch (e) {
        if (
          e instanceof BadGatewayException ||
          e instanceof ServiceUnavailableException
        )
          throw e;
        if (signal?.aborted || attempt) break;
      }
    }
    throw new BadGatewayException('TTS_UNAVAILABLE');
  }
}
export function selectTts() {
  if (process.env.TTS_PROVIDER === 'mock') return new MockTtsProvider();
  const provider = new SpeechProvider();
  if (process.env.TTS_PROVIDER !== 'openai') provider.voices.length = 0;
  return provider;
}
