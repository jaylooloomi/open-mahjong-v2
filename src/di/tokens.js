// @ts-check
/**
 * DI token。用字串方便除錯（錯誤訊息會列出解析路徑）。
 */
export const TOKENS = Object.freeze({
  /** 沙盒設定（SandboxConfig） */
  config: 'config',
  /** 時鐘（Clock）：測試可換成假時鐘 */
  clock: 'clock',
  /** ({seed, rules}) => Match */
  matchFactory: 'matchFactory',
  /** (seat) => Agent：電腦玩家 */
  botFactory: 'botFactory',
  /** HumanController | null */
  human: 'human',
  /** HumanSeatAgent | null */
  humanAgent: 'humanAgent',
  /** Agent[4] */
  agents: 'agents',
  /** EventLog */
  eventLog: 'eventLog',
  /** Auditor | null */
  auditor: 'auditor',
  /** (mode) => {view, scheduler} */
  modeProvider: 'modeProvider',
  /** Session */
  session: 'session',
});

/** 某模式的畫面實作 @param {'rendered'|'headless'} mode */
export const viewToken = (mode) => `view:${mode}`;

/** 某模式的節奏實作 @param {'rendered'|'headless'} mode */
export const schedulerToken = (mode) => `scheduler:${mode}`;
