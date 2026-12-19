import {
  BadRequestException,
  GatewayTimeoutException,
  NotFoundException,
} from '@nestjs/common';
import type { GeneratedContent } from '../contents/content.entity';
import type { ContentRepository } from '../contents/content.repository';
import type { GeneratedMedia } from './media.entity';
import type { MediaRepository } from './media.repository';
import { MediaService } from './media.service';
import type {
  AudioStorageProvider,
  GeneratedMediaMetadata,
  TtsProvider,
} from './media.types';
import { MockTtsProvider } from './tts.provider';

class InMemoryAudioStorage implements AudioStorageProvider {
  private readonly files = new Map<
    string,
    { data: Buffer; mimeType: string }
  >();

  async save(key: string, data: Buffer, mimeType: string) {
    this.files.set(key, { data, mimeType });
    return Promise.resolve({ storageKey: key, sizeBytes: data.length });
  }

  async read(storageKey: string) {
    return Promise.resolve(this.files.get(storageKey) ?? null);
  }

  async exists(storageKey: string) {
    return Promise.resolve(this.files.has(storageKey));
  }
}

function makeDialogueContent(id = '42'): GeneratedContent {
  return {
    id,
    session_id: '10',
    type: 'dialogue',
    part: 3,
    title: 'Office Schedule Discussion',
    body: {
      topic: 'office',
      difficulty: 'intermediate',
      transcriptLines: [
        {
          speaker: 'Woman',
          text: 'Did you confirm the conference room for tomorrow?',
          translation: 'Bạn đã xác nhận phòng họp cho ngày mai chưa?',
        },
        {
          speaker: 'Man',
          text: 'Yes, I booked room B for nine o clock.',
          translation: 'Rồi, tôi đã đặt phòng B lúc chín giờ.',
        },
      ],
      targetParts: [3],
      references: [],
      coverageWords: ['confirm'],
      isMockContent: true,
    },
    validation: null,
    created_at: new Date('2026-12-18T10:00:00.000Z'),
  } as unknown as GeneratedContent;
}

describe('MediaService (BE05 Audio & Shadowing)', () => {
  let storedRows: GeneratedMedia[];
  let nextId: number;
  let storage: InMemoryAudioStorage;
  let contentRepo: Pick<ContentRepository, 'findOne'>;
  let mediaRepo: Pick<
    MediaRepository,
    'listByContent' | 'findAudioByContent' | 'findOneById' | 'saveAudioRecord'
  >;

  beforeEach(() => {
    storedRows = [];
    nextId = 81;
    storage = new InMemoryAudioStorage();

    const dialogue = makeDialogueContent('42');
    const reading = {
      ...makeDialogueContent('43'),
      type: 'reading',
      body: {
        topic: 'office',
        difficulty: 'intermediate',
        passage: 'Short notice.',
        targetParts: [7],
        references: [],
        coverageWords: [],
        isMockContent: true,
      },
    } as unknown as GeneratedContent;

    contentRepo = {
      findOne: jest.fn((userId: string, id: string) => {
        if (userId !== '1') return Promise.resolve(null);
        if (id === '42') return Promise.resolve(dialogue);
        if (id === '43') return Promise.resolve(reading);
        return Promise.resolve(null);
      }),
    };

    mediaRepo = {
      listByContent: jest.fn((userId: string, contentId: string) =>
        Promise.resolve(
          userId === '1'
            ? storedRows.filter((r) => r.content_id === contentId)
            : [],
        ),
      ),
      findAudioByContent: jest.fn(
        (userId: string, contentId: string, role = 'dialogue_audio') =>
          Promise.resolve(
            userId === '1'
              ? (storedRows.find(
                  (r) =>
                    r.content_id === contentId &&
                    r.type === 'audio' &&
                    r.role === role,
                ) ?? null)
              : null,
          ),
      ),
      findOneById: jest.fn((userId: string, mediaId: string) =>
        Promise.resolve(
          userId === '1'
            ? (storedRows.find((r) => r.id === mediaId) ?? null)
            : null,
        ),
      ),
      saveAudioRecord: jest.fn(
        (input: {
          contentId: string;
          role: string;
          metadata: GeneratedMediaMetadata;
        }) => {
          const id = String(nextId++);
          const row = {
            id,
            content_id: input.contentId,
            question_id: null,
            type: 'audio',
            role: input.role,
            url: `/api/personalized/media/${id}/stream`,
            metadata: input.metadata,
            created_at: new Date('2026-12-18T10:05:00.000Z'),
          } as GeneratedMedia;
          storedRows.push(row);
          return Promise.resolve(row);
        },
      ),
    };
  });

  it.each([0, 1, 3, 24, 25])(
    'validates %i utterances and optional translations',
    async (n) => {
      const row = makeDialogueContent('42');
      row.body.transcriptLines = Array.from({ length: n }, (_, i) => ({
        speaker: 'S' + (i % 3),
        text: 'Please confirm.',
        translation: '',
      }));
      jest.mocked(contentRepo.findOne).mockResolvedValue(row);
      const svc = new MediaService(
        contentRepo as ContentRepository,
        mediaRepo as MediaRepository,
        new MockTtsProvider(),
        storage,
      );
      if (n === 0 || n > 24) {
        await expect(svc.generateAudio('1', '42')).rejects.toThrow();
        return;
      }
      const result = await svc.generateAudio('1', '42');
      expect(result.subtitles).toHaveLength(n);
      expect(result.subtitles[0].vocabulary).toEqual(['confirm']);
      expect(result.subtitles[n - 1].endMs).toBe(
        result.durationSeconds! * 1000,
      );
    },
  );
  it.each(['blank', 'partial', 'disk'])(
    'does not publish on %s failure',
    async (mode) => {
      const tts = new MockTtsProvider();
      const row = makeDialogueContent('42');
      if (mode === 'blank') row.body.transcriptLines![0].text = ' ';
      jest.mocked(contentRepo.findOne).mockResolvedValue(row);
      if (mode === 'partial')
        jest
          .spyOn(tts, 'synthesizeLine')
          .mockImplementationOnce((input, signal) =>
            new MockTtsProvider().synthesizeLine(input, signal),
          )
          .mockRejectedValueOnce(Error());
      if (mode === 'disk')
        jest.spyOn(storage, 'save').mockRejectedValueOnce(Error());
      const svc = new MediaService(
        contentRepo as ContentRepository,
        mediaRepo as MediaRepository,
        tts,
        storage,
      );
      await expect(svc.generateAudio('1', '42')).rejects.toThrow();
      expect(mediaRepo.saveAudioRecord).not.toHaveBeenCalled();
    },
  );
  it('generates dialogue audio with distinct speaker voices, EN/VI subtitles, and honest estimated timestamps', async () => {
    const tts = new MockTtsProvider();
    const service = new MediaService(
      contentRepo as ContentRepository,
      mediaRepo as MediaRepository,
      tts,
      storage,
    );

    const result = await service.generateAudio('1', '42');

    expect(result.id).toBe('81');
    expect(result.contentId).toBe('42');
    expect(result.kind).toBe('audio');
    expect(result.url).toBe('/api/personalized/media/81/stream');
    expect(result.isMock).toBe(true);
    expect(result.hasVerifiedTimestamps).toBe(false);
    expect(result.timestampSource).toBe('estimated');
    expect(result.durationSeconds).toBeGreaterThan(0);
    expect(result.speakerVoices['Woman'].gender).toBe('female');
    expect(result.speakerVoices['Man'].gender).toBe('male');
    expect(result.subtitles).toHaveLength(2);
    expect(result.subtitles[0].startSec).toBe(0);
    expect(result.subtitles[0].endSec).toBe(result.subtitles[1].startSec);
    expect(result.subtitles[0].translation).toContain('phòng họp');
    expect(result.subtitles[0].timestampSource).toBe('estimated');
    // Must never leak internal storageKey
    expect('storageKey' in result).toBe(false);

    // Stream works for owner
    const stream = await service.getMediaStream('1', '81');
    const vtt = await service.getMediaStream('1', '81', true);
    expect(vtt.data.toString()).toContain('WEBVTT');
    expect(vtt.data.toString()).toContain('phòng họp');
    expect(stream.mimeType).toBe('audio/wav');
    expect(stream.data.subarray(0, 4).toString('ascii')).toBe('RIFF');
  });

  it('reuses cached audio on repeated calls without re-invoking TTS', async () => {
    const tts = new MockTtsProvider();
    const spy = jest.spyOn(tts, 'synthesizeLine');
    const service = new MediaService(
      contentRepo as ContentRepository,
      mediaRepo as MediaRepository,
      tts,
      storage,
    );

    const first = await service.generateAudio('1', '42');
    const second = await service.generateAudio('1', '42');

    expect(second.id).toBe(first.id);
    expect(spy).toHaveBeenCalledTimes(2); // 2 lines synthesized once
  });

  it('deduplicates concurrent generation requests for the same content', async () => {
    const tts = new MockTtsProvider();
    const spy = jest.spyOn(tts, 'synthesizeLine');
    const service = new MediaService(
      contentRepo as ContentRepository,
      mediaRepo as MediaRepository,
      tts,
      storage,
    );

    const [a, b] = await Promise.all([
      service.generateAudio('1', '42'),
      service.generateAudio('1', '42'),
    ]);

    expect(a.id).toBe(b.id);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('enforces ownership for generateAudio, listMedia, and getMediaStream', async () => {
    const service = new MediaService(
      contentRepo as ContentRepository,
      mediaRepo as MediaRepository,
      new MockTtsProvider(),
      storage,
    );

    await service.generateAudio('1', '42');

    await expect(service.generateAudio('2', '42')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.listMedia('2', '42')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.getMediaStream('2', '81')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects reading content for audio generation and returns empty array before generation', async () => {
    const service = new MediaService(
      contentRepo as ContentRepository,
      mediaRepo as MediaRepository,
      new MockTtsProvider(),
      storage,
    );

    expect(await service.listMedia('1', '42')).toEqual([]);
    await expect(service.generateAudio('1', '43')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws GatewayTimeoutException when TTS provider exceeds timeout', async () => {
    const originalTimeout = process.env.TTS_TIMEOUT_MS;
    process.env.TTS_TIMEOUT_MS = '30';
    try {
      const slowTts: TtsProvider = {
        name: 'slow-mock',
        isMock: true,
        synthesizeLine: () => new Promise(() => undefined),
      };
      const service = new MediaService(
        contentRepo as ContentRepository,
        mediaRepo as MediaRepository,
        slowTts,
        storage,
      );

      await expect(service.generateAudio('1', '42')).rejects.toThrow(
        GatewayTimeoutException,
      );
    } finally {
      if (originalTimeout === undefined) {
        delete process.env.TTS_TIMEOUT_MS;
      } else {
        process.env.TTS_TIMEOUT_MS = originalTimeout;
      }
    }
  });
});
