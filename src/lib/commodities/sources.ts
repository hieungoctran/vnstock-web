// RSS feeds for the gold / bitcoin / oil desk (ported from market-news-sell/lib/sources.mjs).
export type FeedAsset = "XAU" | "BTC" | "OIL" | "MACRO" | null;
export interface Feed { name: string; url: string; asset: FeedAsset; aggregator?: boolean }
const gn = (q: string, lang = "en") =>
  lang === 'vi'
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=vi&gl=VN&ceid=VN:vi`
    : `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;

export const FEEDS: Feed[] = [
  // ---- Google News (gom Reuters, Bloomberg, WSJ, FT, CNBC, Kitco...) ----
  { name: 'Google News: Gold', url: gn('gold price OR XAUUSD OR bullion when:3d'), asset: 'XAU', aggregator: true },
  { name: 'Google News: Gold Fed', url: gn('gold Fed dollar yields when:3d'), asset: 'XAU', aggregator: true },
  { name: 'Google News: Bitcoin', url: gn('bitcoin price OR BTC when:3d'), asset: 'BTC', aggregator: true },
  { name: 'Google News: Bitcoin ETF', url: gn('bitcoin ETF flows OR liquidations when:3d'), asset: 'BTC', aggregator: true },
  { name: 'Google News: Oil', url: gn('oil prices Brent WTI when:3d'), asset: 'OIL', aggregator: true },
  { name: 'Google News: OPEC', url: gn('OPEC+ OR crude inventories OR Hormuz when:3d'), asset: 'OIL', aggregator: true },
  { name: 'Google News: Fed/Macro', url: gn('Federal Reserve rate hike OR Treasury yields OR dollar index when:3d'), asset: 'MACRO', aggregator: true },
  { name: 'Google News VN: Vàng', url: gn('giá vàng thế giới when:3d', 'vi'), asset: 'XAU', aggregator: true },
  { name: 'Google News VN: Bitcoin', url: gn('bitcoin when:3d', 'vi'), asset: 'BTC', aggregator: true },
  { name: 'Google News VN: Dầu', url: gn('giá dầu when:3d', 'vi'), asset: 'OIL', aggregator: true },

  // ---- Nguồn trực tiếp ----
  { name: 'FXStreet', url: 'https://www.fxstreet.com/rss/news', asset: null },
  { name: 'ForexLive', url: 'https://www.forexlive.com/feed/news', asset: null },
  { name: 'Investing.com Commodities', url: 'https://www.investing.com/rss/news_11.rss', asset: null },
  { name: 'Investing.com Economy', url: 'https://www.investing.com/rss/news_14.rss', asset: 'MACRO' },
  { name: 'Investing.com Crypto', url: 'https://www.investing.com/rss/news_301.rss', asset: 'BTC' },
  { name: 'CNBC Finance', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664', asset: null },
  { name: 'CNBC Energy', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19836768', asset: 'OIL' },
  { name: 'MarketWatch', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', asset: null },
  { name: 'Yahoo Finance', url: 'https://finance.yahoo.com/rss/topstories', asset: null },
  { name: 'Google News: Reuters commodities', url: gn('site:reuters.com gold OR oil OR bitcoin when:3d'), asset: null, aggregator: true },
  { name: 'Google News: Kitco', url: gn('site:kitco.com when:4d'), asset: 'XAU', aggregator: true },
  { name: 'Google News: Bloomberg', url: gn('site:bloomberg.com gold OR oil OR bitcoin when:3d'), asset: null, aggregator: true },
  { name: 'Mining.com', url: 'https://www.mining.com/feed/', asset: null },
  { name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', asset: 'BTC' },
  { name: 'Cointelegraph', url: 'https://cointelegraph.com/rss', asset: 'BTC' },
  { name: 'Decrypt', url: 'https://decrypt.co/feed', asset: 'BTC' },
  { name: 'Bitcoin Magazine', url: 'https://bitcoinmagazine.com/feed', asset: 'BTC' },
  { name: 'The Block', url: 'https://www.theblock.co/rss.xml', asset: 'BTC' },
  { name: 'CryptoSlate', url: 'https://cryptoslate.com/feed/', asset: 'BTC' },
  { name: 'OilPrice.com', url: 'https://oilprice.com/rss/main', asset: 'OIL' },
  { name: 'Google News: Rigzone/Argus', url: gn('site:rigzone.com OR site:argusmedia.com crude when:4d'), asset: 'OIL', aggregator: true },
];

// Nguồn uy tín cao → trọng số lớn hơn khi chấm điểm
export const TIER1 = /reuters|bloomberg|wall street journal|wsj|financial times|\bft\b|cnbc|marketwatch|associated press|\bap\b|barron|kitco|coindesk|the block|oilprice|s&p global|argus|nikkei|economist|investing\.com|fxstreet|forexlive|vnexpress|cafef|vietstock|thanh niên|tuổi trẻ/i;
