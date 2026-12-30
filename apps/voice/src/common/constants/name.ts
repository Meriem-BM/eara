import type { AssistantName } from '@eara/voice';

export const NAME = 'Eara';

export const EARA: AssistantName = {
  name: NAME,
  /** Era, Eira, Ira, Erra, Ara: the name written the way it sounds. */
  soundsLike: /^(e|a|i|ei|ai|ay|ea|ee|ey)r{1,2}(a|ah)$/,
};
