import { SubscriptionService } from '../../subscription/subscription.service';
import type { Settle } from '../../subscription/subscription.service';
import {
  BadRequestException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ContentRepository } from '../contents/content.repository';
import { isUnsignedBigIntId } from '../unsigned-bigint-id';
import { AUDIO_STORAGE } from './audio-storage.service';
import type { GeneratedMedia } from './media.entity';
import { MediaRepository } from './media.repository';
import type {
  AudioStorageProvider,
  GeneratedMediaMetadata,
  GeneratedMediaResponse,
  SubtitleCue,
  TimestampSource,
  TtsProvider,
  TtsSegmentResult,
} from './media.types';
import { mapSpeakersToVoices } from './speaker-voice.mapper';
import { concatWavBuffers, TTS_PROVIDER } from './tts.provider';

const DEFAULT_TTS_TIMEOUT_MS = 15_000;
const DIALOGUE_AUDIO_ROLE = 'dialogue_audio';

export function toMediaResponse(row: GeneratedMedia): GeneratedMediaResponse {
  const meta = row.metadata;
  const timestampSource: TimestampSource = meta?.timestampSource ?? 'none';
  const hasVerifiedTimestamps =
    meta?.hasVerifiedTimestamps === true &&
    timestampSource === 'verified' &&
    meta?.isMock !== true;

  return {
    id: row.id,
    contentId: row.content_id,
    kind: row.type,
    role: row.role,
    url: row.url,
    mimeType: meta?.mimeType ?? null,
    durationSeconds:
      typeof meta?.durationSeconds === 'number' ? meta.durationSeconds : null,
    hasVerifiedTimestamps,
    timestampSource,
    isMock: meta?.isMock ?? false,
    speakerVoices: meta?.speakerVoices ?? {},
    subtitles: Array.isArray(meta?.subtitles) ? meta.subtitles : [],
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class MediaService {
  private readonly inFlight = new Map<
    string,
    Promise<GeneratedMediaResponse>
  >();
  private readonly timeoutMs: number;

  constructor(
    private readonly contents: ContentRepository,
    private readonly mediaRepo: MediaRepository,
    @Inject(TTS_PROVIDER) private readonly tts: TtsProvider,
    @Inject(AUDIO_STORAGE) private readonly storage: AudioStorageProvider,
    private readonly plans?: SubscriptionService,
  ) {
    const configured = Number(process.env.TTS_TIMEOUT_MS);
    this.timeoutMs =
      Number.isFinite(configured) && configured > 0
        ? configured
        : DEFAULT_TTS_TIMEOUT_MS;
  }

  async generateAudio(
    userId: string,
    rawContentId: string,
  ): Promise<GeneratedMediaResponse> {
    if (!isUnsignedBigIntId(rawContentId)) {
      throw new BadRequestException('Mã học liệu không hợp lệ.');
    }
    const contentId = rawContentId;
    const content = await this.contents.findOne(userId, contentId);
    if (!content) {
      throw new NotFoundException('Không tìm thấy học liệu.');
    }
    if (content.type !== 'dialogue' && content.type !== 'talk') {
      throw new BadRequestException(
        'Chỉ hỗ trợ sinh audio cho học liệu hội thoại (dialogue/talk).',
      );
    }

    const lines = content.body?.transcriptLines ?? [];
    if (lines.length === 0) {
      throw new BadRequestException(
        'Học liệu chưa có transcript để sinh audio.',
      );
    }

    const contentHash = this.computeContentHash(contentId, lines);

    // Check cache & reuse before invoking TTS
    const existing = await this.mediaRepo.findAudioByContent(
      userId,
      contentId,
      DIALOGUE_AUDIO_ROLE,
    );
    if (
      existing &&
      existing.metadata?.contentHash === contentHash &&
      existing.metadata?.storageKey &&
      (await this.storage.exists(existing.metadata.storageKey))
    ) {
      return toMediaResponse(existing);
    }

    // Deduplicate concurrent generation requests for the same owner + content
    const flightKey = `${userId}:${contentId}:${contentHash}`;
    const pending = this.inFlight.get(flightKey);
    if (pending) {
      return pending;
    }

    const generate = (settle?: Settle) =>
      this.runGeneration(userId, contentId, lines, contentHash, settle);
    const task = (
      this.plans
        ? this.plans.run(userId, flightKey, { tts: 1 }, generate)
        : generate()
    ).finally(() => {
      this.inFlight.delete(flightKey);
    });
    this.inFlight.set(flightKey, task);
    return task;
  }

  async listMedia(
    userId: string,
    rawContentId: string,
  ): Promise<GeneratedMediaResponse[]> {
    if (!isUnsignedBigIntId(rawContentId)) {
      throw new BadRequestException('Mã học liệu không hợp lệ.');
    }
    const contentId = rawContentId;
    const content = await this.contents.findOne(userId, contentId);
    if (!content) {
      throw new NotFoundException('Không tìm thấy học liệu.');
    }
    const rows = await this.mediaRepo.listByContent(userId, contentId);
    return rows.map(toMediaResponse);
  }

  async getMediaStream(
    userId: string,
    rawMediaId: string,
  ): Promise<{ data: Buffer; mimeType: string }> {
    if (!isUnsignedBigIntId(rawMediaId)) {
      throw new BadRequestException('Mã media không hợp lệ.');
    }
    const mediaId = rawMediaId;
    const row = await this.mediaRepo.findOneById(userId, mediaId);
    if (!row || !row.metadata?.storageKey) {
      throw new NotFoundException('Không tìm thấy media.');
    }
    const stored = await this.storage.read(row.metadata.storageKey);
    if (!stored) {
      throw new NotFoundException('Tệp media không tồn tại.');
    }
    return stored;
  }

  private async runGeneration(
    userId: string,
    contentId: string,
    lines: { speaker: string; text: string; translation: string }[],
    contentHash: string,
    settle?: Settle,
  ): Promise<GeneratedMediaResponse> {
    const speakerVoices = mapSpeakersToVoices(lines.map((l) => l.speaker));
    const segments: TtsSegmentResult[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const speaker = line.speaker.trim() || 'Speaker';
      const voice = speakerVoices[speaker];
      const segment = await this.synthesizeWithTimeout({
        lineId: `${contentId}-line-${i + 1}`,
        order: i + 1,
        speaker,
        text: line.text,
        voice,
      });
      segments.push(segment);
    }

    const combinedBuffer = concatWavBuffers(
      segments.map((segment) => segment.audioBuffer),
    );
    const mimeType = segments[0]?.mimeType ?? 'audio/wav';

    let cursor = 0;
    const subtitles: SubtitleCue[] = segments.map((segment, index) => {
      const startSec = Number(cursor.toFixed(2));
      const endSec = Number((cursor + segment.durationSec).toFixed(2));
      cursor = endSec;
      return {
        lineId: segment.lineId,
        order: segment.order,
        speaker: segment.speaker,
        text: lines[index].text,
        translation: lines[index].translation,
        startSec,
        endSec,
        timestampSource: segment.timestampSource,
      };
    });

    const totalDuration = Number(cursor.toFixed(2));
    const allVerified =
      !this.tts.isMock &&
      segments.every((s) => !s.isMock && s.timestampSource === 'verified');
    const timestampSource: TimestampSource = allVerified
      ? 'verified'
      : segments.some((s) => s.timestampSource === 'estimated')
        ? 'estimated'
        : 'none';

    const storageKey = `content-${contentId}/${contentHash.slice(0, 16)}.wav`;
    const savedFile = await this.storage.save(
      storageKey,
      combinedBuffer,
      mimeType,
    );

    // Re-check before DB write to avoid duplicate rows on race
    const existing = await this.mediaRepo.findAudioByContent(
      userId,
      contentId,
      DIALOGUE_AUDIO_ROLE,
    );
    if (existing && existing.metadata?.contentHash === contentHash) {
      return toMediaResponse(existing);
    }

    const metadata: GeneratedMediaMetadata = {
      provider: this.tts.name,
      isMock: this.tts.isMock,
      mimeType,
      sizeBytes: savedFile.sizeBytes,
      durationSeconds: totalDuration,
      timestampSource,
      hasVerifiedTimestamps: allVerified,
      speakerVoices,
      subtitles,
      storageKey: savedFile.storageKey,
      contentHash,
    };

    const record = await this.mediaRepo.saveAudioRecord(
      {
        contentId,
        role: DIALOGUE_AUDIO_ROLE,
        metadata,
      },
      settle,
    );
    return toMediaResponse(record);
  }

  private async synthesizeWithTimeout(input: {
    lineId: string;
    order: number;
    speaker: string;
    text: string;
    voice: GeneratedMediaMetadata['speakerVoices'][string];
  }): Promise<TtsSegmentResult> {
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(
          new GatewayTimeoutException(
            'Quá thời gian chờ nhà cung cấp TTS khi sinh audio.',
          ),
        );
      }, this.timeoutMs);
    });

    try {
      return await Promise.race([
        this.tts.synthesizeLine(input, controller.signal),
        timeoutPromise,
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private computeContentHash(
    contentId: string,
    lines: { speaker: string; text: string; translation: string }[],
  ): string {
    return createHash('sha256')
      .update(
        JSON.stringify({
          contentId,
          provider: this.tts.name,
          lines: lines.map((l) => [l.speaker, l.text, l.translation]),
        }),
      )
      .digest('hex');
  }
}
