import type { VoiceProfile } from './media.types';

const FEMALE_VOICES: VoiceProfile[] = [
  {
    voiceId: 'en-US-female-1',
    label: 'US Female 1',
    gender: 'female',
    locale: 'en-US',
  },
  {
    voiceId: 'en-GB-female-1',
    label: 'UK Female 1',
    gender: 'female',
    locale: 'en-GB',
  },
];

const MALE_VOICES: VoiceProfile[] = [
  {
    voiceId: 'en-US-male-1',
    label: 'US Male 1',
    gender: 'male',
    locale: 'en-US',
  },
  {
    voiceId: 'en-GB-male-1',
    label: 'UK Male 1',
    gender: 'male',
    locale: 'en-GB',
  },
];

const DEFAULT_POOL: VoiceProfile[] = [
  FEMALE_VOICES[0],
  MALE_VOICES[0],
  FEMALE_VOICES[1],
  MALE_VOICES[1],
];

const FEMALE_HINTS =
  /\b(woman|female|ms\.?|mrs\.?|miss|anna|sarah|emily|lisa|claire|mary)\b/i;
const MALE_HINTS =
  /\b(man|male|mr\.?|john|david|michael|james|robert|mark|tom)\b/i;

export function mapSpeakersToVoices(
  speakers: string[],
): Record<string, VoiceProfile> {
  const mapping: Record<string, VoiceProfile> = Object.create(null) as Record<
    string,
    VoiceProfile
  >;
  let femaleIdx = 0;
  let maleIdx = 0;
  let poolIdx = 0;

  for (const raw of speakers) {
    const speaker = raw.trim() || 'Speaker';
    if (mapping[speaker]) {
      continue;
    }
    if (FEMALE_HINTS.test(speaker)) {
      mapping[speaker] = FEMALE_VOICES[femaleIdx % FEMALE_VOICES.length];
      femaleIdx++;
    } else if (MALE_HINTS.test(speaker)) {
      mapping[speaker] = MALE_VOICES[maleIdx % MALE_VOICES.length];
      maleIdx++;
    } else {
      mapping[speaker] = DEFAULT_POOL[poolIdx % DEFAULT_POOL.length];
      poolIdx++;
    }
  }

  return mapping;
}
