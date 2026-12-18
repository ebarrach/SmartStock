export default {
  /**
   * Reads a SmartStock preference from the browser storage.
   * @param key - Local storage key.
   * @returns Stored value or null.
   */
  async getItem(key: string) {
    return localStorage.getItem(key);
  },
  /**
   * Persists a SmartStock preference in browser storage.
   * @param key - Local storage key.
   * @param value - Serialized preference value.
   */
  async setItem(key: string, value: string) {
    localStorage.setItem(key, value);
  },
};
