/* Shared limits keep Minecraft output bounded in every process. */
((root) => {
  function createLogStore() {
    const entries = [];
    let characters = 0;
    return {
      entries,
      clear() { entries.length = 0; characters = 0; },
      append(entry) {
        const raw = String(entry?.line || '');
        const item = { ...entry, line: raw.length > 8192 ? raw.slice(0, 8192) + '… [truncated]' : raw };
        entries.push(item);
        characters += item.line.length;
        while (entries.length > 1500 || characters > 512 * 1024) characters -= entries.shift().line.length;
        return item;
      }
    };
  }
  if (typeof module === 'object' && module.exports) module.exports = { createLogStore };
  else root.createLogStore = createLogStore;
})(globalThis);
