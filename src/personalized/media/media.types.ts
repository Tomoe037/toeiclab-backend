export type TimestampSource = 'verified' | 'estimated' | 'none';

export type VoiceProfile = {
  voiceId: string;
  label: string;
  gender: 'female' | 'male' | 'neutral';
  locale: 'en-US' | 'en-GB';
};

export type SubtitleCue = {
  segmentId?: string;
  utteranceId?: string;
  speakerId?: string;
  startMs?: number;
  endMs?: number;
  durationMs?: number;
  vocabulary?: string[];
  lineId: string;
  order: number;
  speaker: string;
  text: string;
  translation: string;
  startSec: number | null;
  endSec: number | null;
  timestampSource: TimestampSource;
};

export type TtsSegmentInput = {
  lineId: string;
  order: number;
  speaker: string;
  text: string;
  voice: VoiceProfile;
};

export type TtsSegmentResult = {
  lineId: string;
  order: number;
  speaker: string;
  voiceId: string;
  audioBuffer: Buffer;
  mimeType: string;
  durationSec: number;
  isMock: boolean;
  timestampSource: TimestampSource;
};

export interface TtsProvider {
  readonly model?: string;
  readonly voices?: string[];
  readonly name: string;
  readonly isMock: boolean;
  synthesizeLine(
    input: TtsSegmentInput,
    signal?: AbortSignal,
  ): Promise<TtsSegmentResult>;
}

export interface AudioStorageProvider {
  save(
    key: string,
    data: Buffer,
    mimeType: string,
  ): Promise<{ storageKey: string; sizeBytes: number }>;
  read(storageKey: string): Promise<{ data: Buffer; mimeType: string } | null>;
  remove?(key: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}

export type GeneratedMediaMetadata = {
  sessionId?: string;
  provider: string;
  isMock: boolean;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  timestampSource: TimestampSource;
  hasVerifiedTimestamps: boolean;
  speakerVoices: Record<string, VoiceProfile>;
  subtitles: SubtitleCue[];
  storageKey: string;
  contentHash: string;
};

export type GeneratedMediaResponse = {
  sessionId?: string;
  provider?: string;
  id: string;
  contentId: string;
  kind: 'audio' | 'image' | 'video' | 'subtitle';
  role: string;
  url: string;
  mimeType: string | null;
  durationSeconds: number | null;
  hasVerifiedTimestamps: boolean;
  timestampSource: TimestampSource;
  isMock: boolean;
  speakerVoices: Record<string, VoiceProfile>;
  subtitles: SubtitleCue[];
  createdAt: string;
};

export type PracticeMediaDraft = {
  mediaId: string;
  utteranceIds: string[];
  mode: 'listening' | 'sentence' | 'shadowing' | 'dictation' | 'fill';
  maskPercent?: 30 | 50 | 100;
};
export type ShadowingAttemptDraft = {
  practiceId: string;
  attemptId: string;
  utteranceId: string;
  recording: null | { durationMs: number; mimeType: string };
  assessment: null;
};
