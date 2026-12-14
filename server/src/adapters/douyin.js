const { BaseAdapter } = require('./base');
const { ParseError } = require('./xiaohongshu');

/**
 * 扩展示例：新增平台时继承 BaseAdapter，实现 match 与 parse，
 * 并在 src/app.js 中调用 registry.register(new DouyinAdapter())。
 */
class DouyinAdapter extends BaseAdapter {
  constructor() {
    super('douyin', '抖音');
  }

  match(url) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'douyin.com' || host.endsWith('.douyin.com');
    } catch {
      return false;
    }
  }

  async parse() {
    throw new ParseError('NOT_IMPLEMENTED', '抖音适配器即将上线，当前请使用小红书链接');
  }
}

module.exports = { DouyinAdapter };
