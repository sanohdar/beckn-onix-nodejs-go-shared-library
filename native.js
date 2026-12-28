const addon = require('./build/onix.node');

const stats = (exports.stats = {});
// Keep the existing Promise API and Go error mapping for all six plugins.
for (const [name, invoke] of Object.entries(addon)) {
  exports[name] = async (args) => {
    const count = (stats[name] ??= { active: 0, calls: 0, elapsedMs: 0 });
    const start = performance.now();
    count.active++;
    count.calls++;
    let result;
    try {
      result = JSON.parse(await invoke(JSON.stringify(args)));
    } finally {
      count.active--;
      count.elapsedMs += performance.now() - start;
    }
    if (result.kind) {
      throw Object.assign(new Error(result.message || result.kind), {
        kind: result.kind,
      });
    }
    if (!Object.hasOwn(result, 'value'))
      throw new Error('Invalid native response');
    return result.value;
  };
}
