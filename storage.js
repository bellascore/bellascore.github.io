import {defaultNames, validRound, SOLO, TEAMS, TARGETS} from './scoring.js';

export const LEGACY_KEY = 'bella-score:games:1';
export const STORAGE_KEY = 'bella-score:games:2';
export const DRAFT_KEY = 'bella-score:editor:1';

function createGame(mode) {
  return {mode, target:mode===TEAMS ? 1001 : 701, players:[...defaultNames(mode)], rounds:[]};
}
export function fresh() {
  return {...createGame(SOLO), other:createGame(TEAMS), archive:[], revision:0};
}

function isGame(game, archived=false) {
  if (!game || ![SOLO,TEAMS].includes(game.mode)) return false;
  const n = defaultNames(game.mode).length;
  return (TARGETS.includes(game.target) || (archived && game.target===null && game.mode===SOLO)) &&
    Array.isArray(game.players) && game.players.length===n &&
    game.players.every(s=>typeof s==='string' && s.trim().length>0) &&
    Array.isArray(game.rounds) && game.rounds.every(r=>validRound(r,n));
}
export function savedValue(store) {
  return store.getItem(STORAGE_KEY) ?? store.getItem(LEGACY_KEY);
}
export function deserialize(value) {
  if (!value) return fresh();
  const data = JSON.parse(value);
  if (!Array.isArray(data?.archive) || !Number.isSafeInteger(data.revision)) throw new Error('Invalid saved game');
  if (data.mode===undefined && !data.other) {
    // Old games had three players and no chosen target. Preserve archived scores as played.
    data.mode=SOLO;
    data.target=701;
    data.other=createGame(TEAMS);
    data.archive=data.archive.map(g=>({...g,mode:SOLO,target:null}));
  }
  if (!isGame(data) || !isGame(data.other) || data.other.mode===data.mode ||
    !data.archive.every(g=>isGame(g,true) && Number.isFinite(g.date))) throw new Error('Invalid saved game');
  return data;
}

function snapshot({mode,target,players,rounds}) {
  return {mode,target,players:[...players],rounds};
}
export function switchMode(data, mode) {
  if (mode!==data.other.mode) return;
  const current=snapshot(data);
  Object.assign(data,snapshot(data.other),{other:current});
}
export function endGame(data, date=Date.now(), nextTarget=data.target) {
  if (data.rounds.length) {
    data.archive.unshift({date,...snapshot(data)});
    data.rounds=[];
  }
  if (TARGETS.includes(nextTarget)) data.target=nextTarget;
}
