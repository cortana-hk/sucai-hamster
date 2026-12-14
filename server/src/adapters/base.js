class BaseAdapter {
  /**
   * @param {string} name 平台英文标识，如 xiaohongshu
   * @param {string} label 平台展示名，如 小红书
   */
  constructor(name, label) {
    this.name = name;
    this.label = label;
  }

  // eslint-disable-next-line no-unused-vars
  match(url) {
    throw new Error('match(url) must be implemented');
  }

  // eslint-disable-next-line no-unused-vars
  async parse(url, options = {}) {
    throw new Error('parse(url) must be implemented');
  }
}

module.exports = { BaseAdapter };
