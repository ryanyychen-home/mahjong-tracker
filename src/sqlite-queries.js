export function sqliteQueries(db, onError) {
  function execute(operation, fn) {
    try {
      return fn();
    } catch (error) {
      onError?.(operation, error);
      throw error;
    }
  }
  return {
    get: (sql, ...args) => execute('read', () => db.prepare(sql).get(...args)),
    all: (sql, ...args) => execute('read', () => db.prepare(sql).all(...args)),
    run: (sql, ...args) => execute('write', () => db.prepare(sql).run(...args)),
    exec: (sql) => execute('write', () => db.exec(sql)),
  };
}
