import { playerNameKey } from './player-name.js';

const accents = ['purple', 'blue', 'teal', 'green', 'amber', 'rose'];

// Stable, non-cryptographic FNV-1a mapping; identical normalized names use the
// same accent on every device, independently of the viewer's selected theme.
export function textAccentColor(text) {
  let hash = 2166136261;
  for (const character of playerNameKey(String(text ?? ''))) {
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619) >>> 0;
  }
  return accents[hash % accents.length];
}
