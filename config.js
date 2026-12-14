// 部署好 Cloudflare Worker 后填入地址（如 https://hamster-api.maxshare.co.uk），全站默认走该通道
export const WORKER_URL = 'https://hamster-api.maxshare.co.uk';

// 填入 Google AdSense 发布商 ID（形如 ca-pub-1234567890123456）和广告位 Slot ID 后自动启用广告
export const ADSENSE = {
  client: 'ca-pub-5828310664169234',
  slots: {
    top: '5050322011',
    bottom: '7768643832'
  }
};
