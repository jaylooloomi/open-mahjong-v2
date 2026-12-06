// @ts-check
/**
 * 極簡 DI 容器：以字串 token 註冊工廠，解析時才建立。
 *
 *   const c = new Container();
 *   c.register('clock', () => systemClock);
 *   c.register('session', (c) => new Session({ clock: c.resolve('clock') }));
 *   c.resolve('session');
 *
 * 預設 lifetime 為 singleton（同一個容器內只建一次）；transient 每次解析都重建。
 * fork() 複製一份註冊表（不含已建立的實例），可在副本上覆寫部分綁定而不影響原本的容器。
 */

/**
 * @template T
 * @typedef {(c: Container) => T} Factory
 */

/**
 * @typedef {Object} Registration
 * @property {Factory<unknown>} factory
 * @property {'singleton'|'transient'} lifetime
 * @property {boolean} isValue
 */

export class ResolutionError extends Error {
  /** @param {string} message @param {string[]} path */
  constructor(message, path) {
    super(`${message}（解析路徑：${path.join(' → ')}）`);
    this.name = 'ResolutionError';
    this.path = path;
  }
}

export class Container {
  constructor() {
    /** @type {Map<string, Registration>} */
    this.registrations = new Map();
    /** @type {Map<string, unknown>} */
    this.instances = new Map();
    /** @type {string[]} */
    this.resolving = [];
  }

  /**
   * 註冊工廠。同一個 token 重複註冊時後者覆蓋前者（並丟掉已建立的實例）。
   * @template T
   * @param {string} token
   * @param {Factory<T>} factory
   * @param {{lifetime?: 'singleton'|'transient'}} [options]
   * @returns {this}
   */
  register(token, factory, { lifetime = 'singleton' } = {}) {
    if (typeof token !== 'string' || !token) throw new TypeError('token 必須是非空字串');
    if (typeof factory !== 'function') throw new TypeError(`${token} 的工廠必須是函式`);
    this.registrations.set(token, { factory, lifetime, isValue: false });
    this.instances.delete(token);
    return this;
  }

  /**
   * 直接註冊現成的值。
   * @param {string} token @param {unknown} value @returns {this}
   */
  registerValue(token, value) {
    if (typeof token !== 'string' || !token) throw new TypeError('token 必須是非空字串');
    this.registrations.set(token, { factory: () => value, lifetime: 'singleton', isValue: true });
    this.instances.set(token, value);
    return this;
  }

  /** @param {string} token @returns {boolean} */
  has(token) {
    return this.registrations.has(token);
  }

  /** singleton 是否已經建立過（不會觸發建立） @param {string} token @returns {boolean} */
  isBuilt(token) {
    return this.instances.has(token);
  }

  /** 已註冊的 token（排序） @returns {string[]} */
  tokens() {
    return [...this.registrations.keys()].sort();
  }

  /**
   * @template [T=unknown]
   * @param {string} token
   * @returns {T}
   */
  resolve(token) {
    const registration = this.registrations.get(token);
    const path = [...this.resolving, token];
    if (!registration) throw new ResolutionError(`沒有註冊 ${token}`, path);
    if (registration.lifetime === 'singleton' && this.instances.has(token)) return /** @type {T} */ (this.instances.get(token));
    if (this.resolving.includes(token)) throw new ResolutionError(`循環相依 ${token}`, path);
    this.resolving.push(token);
    try {
      const value = registration.factory(this);
      if (registration.lifetime === 'singleton') this.instances.set(token, value);
      return /** @type {T} */ (value);
    } catch (error) {
      if (error instanceof ResolutionError) throw error;
      const wrapped = new ResolutionError(`建立 ${token} 失敗：${/** @type {Error} */ (error).message}`, path);
      wrapped.cause = error;
      throw wrapped;
    } finally {
      this.resolving.pop();
    }
  }

  /**
   * 選擇性解析：沒註冊時回傳 fallback。
   * @template T @param {string} token @param {T} fallback @returns {T}
   */
  resolveOptional(token, fallback) {
    return this.has(token) ? this.resolve(token) : fallback;
  }

  /** 複製註冊表；用 registerValue 註冊的值會沿用同一個物件。 @returns {Container} */
  fork() {
    const copy = new Container();
    for (const [token, registration] of this.registrations) {
      copy.registrations.set(token, registration);
      if (registration.isValue) copy.instances.set(token, this.instances.get(token));
    }
    return copy;
  }
}

export function createContainer() {
  return new Container();
}
