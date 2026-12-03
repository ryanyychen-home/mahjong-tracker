export function playerNameKey(name) {
  return name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('en-US');
}

const nameCollator = new Intl.Collator('zh-Hant', { sensitivity: 'base', numeric: true });
export function comparePlayerNames(a, b) {
  return (
    nameCollator.compare(playerNameKey(a.name), playerNameKey(b.name)) || a.id.localeCompare(b.id)
  );
}
