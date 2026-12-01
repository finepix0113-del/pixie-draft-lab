export const roles = ['TOP', 'JG', 'MID', 'ADC', 'SUP'];
export const criteria = {matchup:'対面との相性', mastery:'本人の熟練度', ally:'味方構成との相性', enemy:'敵構成への対応力', stable:'操作難易度・安定性'};
export const defaultWeights = {matchup:35, mastery:25, ally:20, enemy:15, stable:5};
export const traitNames = {AD:'物理', AP:'魔法', true:'確定', tank:'前衛', engage:'エンゲージ', peel:'ディスエンゲージ', cc:'CC', aa:'通常攻撃依存', burst:'バースト', sustained:'継続火力', sustain:'回復・シールド', poke:'ポーク', mobility:'機動力', split:'スプリット', team:'集団戦'};

function normalize(term) {
  return term.normalize('NFKC').toLowerCase().replace(/[\s'’._-]/g, '').replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));
}

export function searchChampions(champions, aliases, term) {
  const query = normalize(term);
  return Object.values(champions).filter(c =>
    [c.name, c.englishName || c.id, c.id, ...(aliases[c.id] || [])].some(value => normalize(value).includes(query))
  ).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
}

export function analyze(slots, traits) {
  const selected = Object.entries(slots).filter(([, id]) => id);
  const known = selected.filter(([, id]) => traits[id]);
  const counts = Object.fromEntries(Object.keys(traitNames).map(key =>
    [key, known.filter(([, id]) => traits[id].includes(key)).length]
  ));
  return {selected, known, counts};
}

export function duoFit(slots, traits) {
  const adc = traits[slots.ADC];
  const sup = traits[slots.SUP];
  if (!adc || !sup) return 'ADC・SUPの両方に特性データが必要です。';
  if (adc.includes('aa') && (sup.includes('sustain') || sup.includes('peel'))) return 'SUPの保護でADCの通常攻撃を続けやすい組み合わせ。';
  if (sup.includes('engage') && (adc.includes('burst') || adc.includes('cc'))) return 'SUPの仕掛けにADCの火力やCCを重ねやすい組み合わせ。';
  if (adc.includes('poke') && sup.includes('poke')) return '射程を生かしてレーンを削る組み合わせ。';
  return '仕掛けの前にADCの射程と追撃距離を確認。';
}

export function matchupGuide(strategy, role, champion, opponent) {
  return strategy.pool[role].includes(champion) ? strategy.matchups[champion+':'+opponent] : undefined;
}

export function rankPicks({pool, ally, enemy, role, weights, strategy}) {
  const opponent = enemy[role];
  const allies = analyze({...ally, [role]: ''}, strategy.traits);
  const enemies = analyze(enemy, strategy.traits);
  return pool.filter(({id}) => ![...Object.values(enemy), ...Object.values({...ally, [role]: ''})].includes(id)).map(({id, mastery}) => {
    const traits = strategy.traits[id];
    const match = matchupGuide(strategy, role, id, opponent);
    const parts = [];
    const add = (criterion, value, reason) => parts.push({criterion, value, reason, weight:weights[criterion] || 0});
    if (match) add('matchup', .5 + .35 * match.rating, match.rating > 0 ? '収録対面で有利' : match.rating < 0 ? '収録対面で不利' : '収録対面で互角');
    if (mastery) add('mastery', mastery / 5, '自己評価 ' + mastery + ' / 5');
    if (traits && allies.known.length) {
      const needsTank = !allies.counts.tank;
      const fillsTank = needsTank && traits.includes('tank');
      const needsMagic = allies.counts.AD > allies.counts.AP;
      const fillsMagic = needsMagic && traits.includes('AP');
      const addsEngage = !allies.counts.engage && traits.includes('engage');
      const reasons = [fillsTank && '前衛を補える', fillsMagic && '魔法火力を足せる', addsEngage && '仕掛けを足せる'].filter(Boolean);
      add('ally', reasons.length ? Math.min(.95, .55 + reasons.length * .15) : needsTank ? .38 : .5,
        reasons.join('・') || (needsTank ? '既知の味方枠の前衛不足が残る' : '既知の味方特性に大きな補完なし'));
    }
    if (traits && enemies.known.length) {
      const dive = !!enemies.counts.engage;
      const front = !!enemies.counts.tank;
      const reasons = [dive && traits.includes('peel') && '敵の飛び込みに対応', front && traits.includes('sustained') && '敵前衛へ継続火力'].filter(Boolean);
      add('enemy', reasons.length ? .8 : dive ? .4 : .5, reasons.join('・') || (dive ? '飛び込みに対する保護手段が限られる' : '既知の敵特性に大きな強みなし'));
    }
    const stability = strategy.stability[id];
    if (stability) add('stable', stability[0], stability[1]);
    const used = parts.reduce((sum, part) => sum + part.weight, 0);
    return {id, parts, blind:!opponent && traits?.includes('blind'), used, score:used ? Math.round(parts.reduce((sum, part) => sum + part.weight * part.value, 0) * 100 / used) : null};
  }).sort((a,b) => (b.score ?? -1) - (a.score ?? -1) || b.used - a.used);
}
