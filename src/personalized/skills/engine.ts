import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { strict } from '../exam/engine';
import type { SkillState } from './store';

export const countWords = (text: string) =>
  (text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length;
const MAX_CHARS = 6000;
const id = /^[A-Za-z0-9_-]{1,80}$/;
export function begin(
  kind: SkillState['kind'],
  taskId: string,
  now: number,
): SkillState {
  return {
    kind,
    taskId,
    taskVersion: 1,
    revision: 0,
    status: 'in_progress',
    startedAt: now,
    submittedAt: null,
    text: '',
    wordCount: 0,
    recording: null,
  };
}
function text(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > MAX_CHARS)
    throw new BadRequestException('INVALID_TEXT');
  return raw.replace(/\r\n/g, '\n');
}
export function saveDraft(s: SkillState, raw: unknown) {
  const body = strict(raw, ['revision', 'text']);
  if (s.status !== 'in_progress') throw new ConflictException('SUBMITTED');
  if (body.revision !== s.revision)
    throw new ConflictException('STALE_REVISION');
  s.text = text(body.text);
  s.wordCount = countWords(s.text);
  s.revision++;
}
export function submitWriting(s: SkillState, raw: unknown, now: number) {
  const body = strict(raw, ['revision', 'submissionId', 'text']);
  if (typeof body.submissionId !== 'string' || !id.test(body.submissionId))
    throw new BadRequestException('INVALID_SUBMISSION');
  const t = text(body.text);
  const signature = createHash('sha256').update(t).digest('hex');
  if (s.status === 'submitted') {
    if (s.submissionId === body.submissionId && s.signature === signature)
      return;
    throw new ConflictException('SUBMITTED');
  }
  if (body.revision !== s.revision)
    throw new ConflictException('STALE_REVISION');
  if (!countWords(t)) throw new BadRequestException('EMPTY_RESPONSE');
  s.text = t;
  s.wordCount = countWords(t);
  s.submissionId = body.submissionId;
  s.signature = signature;
  s.status = 'submitted';
  s.submittedAt = now;
  s.revision++;
}
// Speaking: audio never reaches the server. Only local-recording metadata is accepted.
export function completeSpeaking(s: SkillState, raw: unknown, now: number) {
  const body = strict(raw, ['revision', 'submissionId', 'recording']);
  if (typeof body.submissionId !== 'string' || !id.test(body.submissionId))
    throw new BadRequestException('INVALID_SUBMISSION');
  let recording: SkillState['recording'] = null;
  if (body.recording !== undefined) {
    const r = strict(body.recording, ['mode', 'durationMs']);
    const ms = r.durationMs;
    if (
      !['client-local', 'skipped'].includes(r.mode as string) ||
      (ms !== undefined &&
        (!Number.isInteger(ms) ||
          (ms as number) < 0 ||
          (ms as number) > 300000))
    )
      throw new BadRequestException('INVALID_RECORDING');
    recording = { mode: r.mode as string, durationMs: (ms as number) ?? null };
  }
  const signature = createHash('sha256')
    .update(JSON.stringify(recording))
    .digest('hex');
  if (s.status === 'submitted') {
    if (s.submissionId === body.submissionId && s.signature === signature)
      return;
    throw new ConflictException('SUBMITTED');
  }
  if (body.revision !== s.revision)
    throw new ConflictException('STALE_REVISION');
  s.recording = recording;
  s.submissionId = body.submissionId;
  s.signature = signature;
  s.status = 'submitted';
  s.submittedAt = now;
  s.revision++;
}
