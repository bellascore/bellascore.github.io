// Scoring, history and the live preview use the same calculations.
export const CARD_TOTAL = 162;
export const BONUSES = [20, 50, 100, 150, 200];
export const DEFAULT_PLAYERS = ['Igrač 1', 'Igrač 2', 'Igrač 3'];
export const DEFAULT_TEAMS = ['Mi', 'Vi'];
export const indices = [0, 1, 2];
export const SOLO = '1v1v1';
export const TEAMS = '2v2';
export const TARGETS = [501,701,1001];
export const defaultNames = mode => mode === TEAMS ? DEFAULT_TEAMS : DEFAULT_PLAYERS;

export function parseCards(entries) {
  const values = entries.map(value => String(value).trim());
  const empty = values.map((v,i)=>v==='' ? i : -1).filter(i=>i>=0);
  if (![2,3].includes(values.length) || values.some(v => v && (!/^\d{1,3}$/.test(v) || +v > CARD_TOTAL))) {
    return { error: 'Bodovi moraju biti cijeli brojevi od 0 do 162.' };
  }
  const scores = values.map(Number);
  const sum = scores.reduce((s, v) => s + v, 0);
  if (sum > CARD_TOTAL) return { error: 'Zbroj je ' + sum + '. Najviše je moguće 162 boda.' };
  if (empty.length > 1 && sum !== CARD_TOTAL) return { incomplete: true };
  if (!empty.length && sum !== CARD_TOTAL) return { error: 'Zbroj je ' + sum + '. Za rundu su potrebna 162 boda.' };
  if (empty.length === 1) scores[empty[0]] = CARD_TOTAL - sum;
  return { scores, auto: empty };
}

export function validRound(r, count = r?.cards?.length) {
  return !!r && [2,3].includes(count) && Number.isInteger(r.caller) &&
    r.caller>=0 && r.caller<count && Array.isArray(r.cards) &&
    r.cards.length === count && r.cards.every(n => Number.isInteger(n) && n >= 0) &&
    r.cards.reduce((s, n) => s + n, 0) === CARD_TOTAL &&
    Array.isArray(r.declarations) && r.declarations.length === count &&
    r.declarations.every(n => Number.isSafeInteger(n) && n >= 0 && n < 10000000) &&
    (r.sweep === undefined || typeof r.sweep === 'boolean');
}

function calculateTeams({caller,cards,declarations,sweep=true}) {
  const opponent = 1-caller;
  const all = sweep ? cards.indexOf(CARD_TOTAL) : -1;
  const bonus = all >= 0 ? 90 : 0;
  const total = CARD_TOTAL + declarations[0] + declarations[1] + bonus;
  const minimum = Math.floor(total/2)+1;
  const scores = cards.map((v,i)=>v+declarations[i]);
  // A sweep wins the whole deal for either side, including both sets of calls.
  const failed = all >= 0 ? all !== caller : scores[caller] < minimum;
  const takesAll = all >= 0 ? all : failed ? opponent : -1;
  const confirmed = [...declarations];
  let stolen = 0;
  if (takesAll>=0) {
    scores[takesAll] = total;
    scores[1-takesAll] = 0;
    stolen = declarations[1-takesAll];
    confirmed[1-takesAll] = 0;
  }
  return {scores,failed,minimum,confirmed,bonus,stolen,takesAll};
}

export function calculate(round) {
  const {caller,cards,declarations} = round;
  if (cards.length===2) return calculateTeams(round);
  // Keep the original three-player house rules, including no redistribution on a fall.
  const sweep = cards[caller] === CARD_TOTAL;
  const bonus = sweep ? 90 : 0;
  const confirmed = declarations.map((d,i) => cards[i] > 0 ? d : 0);
  const stolen = sweep ? declarations.reduce((s,d,i) => s + (i === caller ? 0 : d), 0) : 0;
  const scores = cards.map((v,i) => v + confirmed[i] + (i === caller ? bonus + stolen : 0));
  const minimum = Math.floor(scores.reduce((s,x) => s+x, 0) / 2) + 1;
  const failed = scores[caller] < minimum;
  if (failed) scores[caller] = 0;
  return {scores, failed, minimum, confirmed, bonus, stolen};
}

export function totals(rounds, count=rounds[0]?.cards.length ?? 3) {
  return rounds.reduce((acc, r) => {
    const {scores} = calculate(r);
    return acc.map((n, i) => n + scores[i]);
  }, Array(count).fill(0));
}

export function standing(scores, target) {
  const high = Math.max(...scores);
  const leaders = scores.flatMap((n,i)=>n===high?[i]:[]);
  const lead = leaders.length===1 ? leaders[0] : -1;
  const reached = TARGETS.includes(target) && high >= target;
  return {high, lead, leaders, tie: reached && lead<0, won: reached && lead>=0};
}
export function roundCount(n) {
  const last = n % 10, tens = n % 100;
  const noun = last === 1 && tens !== 11 ? 'runda' :
    (last >= 2 && last <= 4 && (tens < 12 || tens > 14)) ? 'runde' : 'rundi';
  return n + ' ' + noun;
}
