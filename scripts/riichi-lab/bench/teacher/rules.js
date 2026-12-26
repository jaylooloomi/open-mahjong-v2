// 用 fork.js 的紀錄試不同的立直規則：換了規則，每局多幾點（只算每家每局第一次能立直的那一刻，誤差以一場為單位）。
//   node scripts/riichi-lab/bench/teacher/rules.js 分叉檔…
import { clustered, loadForks } from './dama.js';

const rows = loadForks(process.argv.slice(2)), now = (r) => r.ours === 'R', big = (r) => r.s.yaku && !r.s.furiten && r.s.ron;
/** 規則：true 是立直 */
const RULES = {
  永遠立直: () => true, 照mortal: (r) => (r.them === 'R' || r.them === 'S' ? r.them === 'R' : now(r)),
  ...Object.fromEntries([-600, -300, 300, 600, 900, 1200].map((m) => [`估計差≥${m}`, (r) => r.guess >= m])),
  ...Object.fromEntries([1.05, 1.1, 1.2, 1.3].map((m) => [`立直≥默聽×${m}`, (r) => r.est.R >= r.est.S * m])),
  ...Object.fromEntries([2, 3, 4, 5].map((n) => [`剩${n}巡以內默聽`, (r) => now(r) && r.s.turns > n])),
  ...Object.fromEntries([300, 600, 1000].map((m) => [`剩4巡以內要多${m}`, (r) => r.guess >= (r.s.turns <= 4 ? m : 0)])),
  ...Object.fromEntries([5200, 6400, 7700].map((n) => [`默聽${n}以上就默聽`, (r) => now(r) && !(big(r) >= n)])),
  ...Object.fromEntries([300, 600, 1000].map((m) => [`默聽7700以上要多${m}`, (r) => r.guess >= (big(r) >= 7700 ? m : 0)])),
  '默聽7700以上，好型也默聽': (r) => now(r) && !(big(r) >= 7700 && r.s.live >= 5),
  '默聽7700以上，壞型才默聽': (r) => now(r) && !(big(r) >= 7700 && r.s.live < 5),
  有人立直要多500: (r) => r.guess >= (r.s.foe ? 500 : 0),
};
console.log(`${rows.length} 個局面；「每個局面」是新規則 − 現在（點）`);
for (const [name, f] of Object.entries(RULES)) {
  const [m, e] = clustered(rows, (r) => (f(r) === now(r) ? 0 : f(r) ? r.true : -r.true)), n = rows.filter((r) => f(r) !== now(r));
  const deal = n.reduce((a, r) => a + (f(r) ? 1 : -1) * (r.real.R.deal - r.real.S.deal) / r.times, 0) / rows.length * 100;
  console.log(`${name.padEnd(18)} 改變 ${(100 * n.length / rows.length).toFixed(1).padStart(5)}%  每個局面 ${m.toFixed(1).padStart(7)} ± ${e.toFixed(1)}（${(m / (e || 1)).toFixed(1)}）  放槍 ${deal.toFixed(2)}`);
}
