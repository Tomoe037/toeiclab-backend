import { Injectable } from '@nestjs/common';
import type {
  TtsProvider,
  TtsSegmentInput,
  TtsSegmentResult,
} from './media.types';

export const TTS_PROVIDER = Symbol('TTS_PROVIDER');

const SAMPLE_RATE = 8000;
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
  if (buffers.length === 0) {
    return buildSilentWav(0.2);
  }
  const pcmChunks = buffers.map((buf) =>
    buf.length > 44 && buf.subarray(0, 4).toString('ascii') === 'RIFF'
      ? buf.subarray(44)
      : buf,
  );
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
