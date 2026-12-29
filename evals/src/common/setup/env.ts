import { type EnvSource, readEnv } from '@eara/config';
import { JudgeEnv, TelemetryEnv } from '../schemas/env.ts';

export const readJudgeEnv = (source: EnvSource): JudgeEnv => readEnv(JudgeEnv, source);

export const readTelemetryEnv = (source: EnvSource): TelemetryEnv => readEnv(TelemetryEnv, source);
