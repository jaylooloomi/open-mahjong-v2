// @ts-check
/**
 * 參考影片第一局（影片 00:15.5–01:52）逐格抄錄成的劇本。
 *
 * 東風東局，底 500 每台 200。門風由抓位決定、整將固定：你（下方）西、下家北、對家東、上家南；
 * 莊家是下家。你碰白板後聽 6萬/6條，最後換聽 4條/7條，自摸 4 條：白板、自摸、花牌（菊）各 1 台，
 * 莊家多付莊家 1 台。莊家付 1,300、閒家各 1,100，贏 3,500，抽成 15% 實得 2,975。
 *
 * 抄錄方式與每個數字的出處見 docs/video-hand1.md。名字、稱號、公會都是自己取的（不用影片裡的帳號）。
 *
 * 牌的寫法同 tiles.js：1m..9m 萬、1p..9p 筒、1s..9s 條、E S W N 東南西北、C F P 中發白，
 * 花牌 f1..f4 春夏秋冬、f5..f8 梅蘭菊竹。
 */

/** @type {import('../script.js').HandScript & Record<string, any>} */
export const VIDEO_HAND1 = Object.freeze({
  id: 'video-hand1',
  title: '影片第一局：碰白板後自摸 4 條',
  source: { start: 15.5, end: 112.0 },
  /** 玩家資訊面板底下寫「16張麻將/1圈/5秒/一般局」 */
  rules: { base: 500, perTai: 200, feePercent: 15, rounds: 1 },
  roundWind: 0,
  dealer: 1,
  /** 座位 0 你（下）、1 下家（右）、2 對家（上）、3 上家（左）的門風：西、北、東、南 */
  seatWinds: [2, 3, 0, 1],
  /** 開門骰子（點數 10：從莊家數到對家，對家的牌牆留 10 墩當牌尾）；影片沒有拍到這一擲 */
  dice: [3, 3, 4],
  /**
   * 開場抓位（只影響開場動畫）：骰子點數、四個位置擺的風牌、抓位時坐在上／左／右的是誰（之後換到牌局的座位），
   * 以及那時畫面上的所在地標籤。
   */
  seatDraw: {
    dice: [5, 4, 6],
    winds: { bottom: '東', right: '南', top: '西', left: '北' },
    seats: { top: 3, left: 2, right: 1 },
    pins: { top: { text: '新北市', icon: true }, right: { text: '海外地區', icon: false } },
  },
  players: [
    { name: '阿明', title: '牌桌新秀', level: 5, coins: 435752, score: 0, rating: 507, wins: 10352, winRate: 44, guild: '沙盒研究會', region: '', tag: '海外 菁英' },
    { name: '小凱', title: '春季挑戰者', level: 5, coins: 703726, score: 0, rating: 329, wins: 5734, winRate: 46, guild: 'Coins', region: '新北市', tag: '新北市 菁英' },
    { name: '芸芸', title: '我就是好手', level: 5, coins: 16172, score: 0, rating: 537, wins: 6830, winRate: 40, guild: '麻將同好會', region: '' },
    { name: '志豪', title: '無', level: 7, coins: 2758, score: 0, rating: 71, wins: 1243, winRate: 38, guild: '目前沒有公會', region: '' },
  ],
  /** 配牌（依發牌順序；你的那份照影片配牌當下由左到右的順序） */
  hands: [
    '1p P 6m N 6s 1s f5 6p N f7 6s 6m 7p P 8p 4s',
    '3m 4m 4m 5m 5m 6m 7m 8m 1p 3p 5p 5s 8s 8s S S',
    '5m 6m 7m 7m 3p 4p 1s 1s 3s 7s 8s C C C f1 f6',
    '8m 8m 8m 9m 9m 5p 7p 8p 9p 2s 2s 3s 3s 4s E E',
  ],
  /**
   * 牌頭依序摸到的牌：莊家第 17 張起共 23 張（別家摸了就打，摸打），
   * 接著是牌局結束時還在牌牆上的 50 張（全開看牌畫面逐張抄錄）：
   * 下方剩的發、左方 18 墩（由下往上，每墩上層、下層）、上方 7 墩（由左往右）。
   */
  draws: [
    'F W W 3p 2m 2p 9p F P 5s 7s 7s S 3m 1m 2p W 2m 5s 5m 9p f2 4s',
    'F',
    '8p 6p 1s 5p 4s 1m P 6s 1p 4m 1m 8s 2m S 7p 6s 5p F 9m E 2p 7s 2s 6p N 1m f8 3m 4m 4p 2m 2s 4p 7m 9p 9s',
    '3m f4 7p 9m 3s 8p 5s E W 9s 9s 6p 4p',
  ].join(' '),
  /** 牌尾依序補到的牌：對家補春蘭、你補梅菊、對家槓中、上家補夏秋 */
  back: '2p 9s N C 1p f3 3p',
  /** 結算面板右下的牌局獎勵（票券張數） */
  reward: 3,
  /** 四家 16 張配完的時間（之前是抓位、玩家資訊與四輪配牌；開場各段時間從這裡起算） */
  dealAt: 20.0,
  /** 補花理牌完、莊家摸第 17 張，頂列按鈕出現 */
  playAt: 20.5,
  /** 莊家第一手的倒數開始（影片 21.57 秒 5 變 4） */
  firstTurnAt: 20.57,
  /** 時間軸（影片秒數）。別家考慮吃碰但放棄的，放棄時間取下一家開始摸牌的那一刻。 */
  steps: [
    [22.6, 1, 'discard', 'F'],
    [23.0, 2, 'draw', 'W'],
    [24.5, 2, 'discard', 'W'],
    [24.8, 3, 'draw', 'W'],
    [26.1, 3, 'discard', 'W'],
    [26.5, 0, 'draw', '3p'],
    [29.3, 0, 'discard', 'C'],
    [30.7, 2, 'kong'],
    [32.8, 2, 'discard', '1p'],
    [33.0, 3, 'draw', '2m'],
    [34.7, 3, 'discard', '2m'],
    [35.2, 0, 'draw', '2p'],
    [36.8, 0, 'discard', '1s'],
    [37.1, 1, 'draw', '9p'],
    [38.9, 1, 'discard', '9p'],
    [39.3, 2, 'draw', 'F'],
    [40.8, 2, 'discard', 'F'],
    [41.2, 3, 'draw', 'P'],
    [43.5, 3, 'discard', 'P'],
    [44.8, 0, 'pong'],
    [46.1, 0, 'discard', '4s'],
    [46.2, 1, 'draw', '5s'],
    [52.3, 1, 'discard', '5s'],
    [52.6, 2, 'draw', '7s'],
    [55.0, 2, 'discard', '7s'],
    [55.3, 3, 'draw', '7s'],
    [58.2, 3, 'discard', '7s'],
    [58.6, 0, 'draw', 'S'],
    [60.1, 0, 'cancel'],
    [60.2, 0, 'discard', 'S'],
    [61.7, 1, 'pong'],
    [62.9, 1, 'discard', '5s'],
    [63.3, 2, 'draw', '3m'],
    [65.4, 2, 'discard', '3m'],
    [65.8, 3, 'draw', '1m'],
    [67.7, 3, 'discard', '1m'],
    [68.3, 0, 'draw', '2p'],
    [69.7, 0, 'cancel'],
    [69.9, 0, 'discard', '2p'],
    [71.3, 1, 'chow', '1p'],
    [73.6, 1, 'discardReady', '5p'],
    [73.9, 2, 'draw', 'W'],
    [75.4, 2, 'discard', 'W'],
    [75.7, 3, 'draw', '2m'],
    [78.5, 3, 'discard', '2m'],
    [78.8, 0, 'draw', '5s'],
    [81.4, 0, 'cancel'],
    [81.5, 0, 'discard', '6s'],
    [81.9, 1, 'draw', '5m'],
    [85.1, 1, 'discard', '5m'],
    [87.0, 2, 'pass'],
    [87.0, 2, 'draw', '9p'],
    [88.1, 2, 'discard', '9p'],
    [91.4, 3, 'pass'],
    [91.4, 3, 'draw', 'f2 f3 3p'],
    [95.2, 3, 'discard', '3p'],
    [96.5, 0, 'pass'],
    [96.6, 0, 'draw', '4s'],
    [97.7, 0, 'tsumo'],
  ],
  /** 影片上方「剩餘張數」在這些時間的讀數 */
  counterAt: [[22.0, 59], [27.5, 56], [36.0, 52], [44.0, 49], [59.5, 45], [69.0, 42], [80.0, 39], [95.8, 34], [97.0, 33]],
  /** 你的提示列在影片裡的樣子：ready = 吃碰槓聽胡列（聽亮藍＋說明），lateReady = 補聽／補槓 */
  prompts: [
    [43.5, 'claim', 'pong'], [44.9, 'turn', 'ready'], [58.6, 'turn', 'ready'],
    [68.3, 'turn', 'lateReady'], [78.8, 'turn', 'lateReady'], [95.3, 'claim', 'chow'], [96.6, 'turn', 'tsumo'],
  ],
  /**
   * 上家傳的貼圖：三張一組直排在畫面左緣，約 3 秒（開始、結束都是影片秒數）。
   * 圖是本沙盒自己畫的（見 view/stickers.js），只照影片的時間、位置與大小。
   */
  stickers: [
    [20.55, 23.65, 3, ['feed', 'god', 'come']],
    [31.0, 33.7, 3, ['long', 'grr', 'cry']],
    [46.3, 49.3, 3, ['play', 'tile', 'feed']],
    [49.85, 52.65, 3, ['feed', 'grr', 'long']],
    [62.0, 64.7, 3, ['long', 'grr', 'cry']],
    [71.65, 73.5, 3, ['long', 'grr', 'cry']],
    [73.9, 76.55, 3, ['feed', 'cry', 'grr']],
    [97.95, 100.2, 3, ['feed', 'grr', 'long']],
  ],
  expect: {
    winner: 0,
    winType: 'tsumo',
    tile: '4s',
    items: [['自摸', 1], ['白板', 1], ['花牌', 1]],
    /** 結算面板上的台數明細（影片的排列，含莊家） */
    settlementItems: [['白板', 1], ['自摸', 1], ['花牌', 1], ['莊家', 1]],
    totalTai: 4,
    dealerTai: 1,
    deltas: [3500, -1300, -1100, -1100],
    netDeltas: [2975, -1300, -1100, -1100],
    coinsAfter: [438727, 702426, 15072, 1658],
    ratingAfter: [537, 329, 537, 71],
    hands: [
      '6m 6m 1p 2p 3p 6p 7p 8p 5s 6s N N N 4s',
      '3m 4m 4m 5m 5m 6m 7m 8m 8s 8s',
      '5m 6m 7m 7m 2p 3p 4p 1s 1s 3s 7s 8s 9s',
      '8m 8m 8m 9m 9m 5p 7p 8p 9p 2s 2s 3s 3s 4s E E',
    ],
    melds: [['pong P'], ['pong S', 'chow 1p 2p 3p'], ['kong C'], []],
    flowers: ['f5 f7', '', 'f1 f6', 'f2 f3'],
    rivers: ['1s 4s 6s', 'F 9p 5s 5s 5p 5m', 'W 1p F 7s 3m W 9p', 'W 2m 7s 1m 2m 3p'],
    ready: [false, true, false, false],
    wall: { remaining: 50, drawable: 33, head: 87, tail: 137 },
  },
});
