import { siUnit } from './ifc.mjs';
import { questionRejection } from './grounding.mjs';
/**
 * Deterministic IFC question answering for the Stoa ifc_models templates in nine languages
 * (EN, ET, DA, NL, DE, ES, PL, RO, IT). Counts come from typed elements contained in a storey;
 * areas, lengths and volumes from the model's stored base quantities (NetFloorArea, Length,
 * NetSideArea, NetVolume), else the measured plan area of the space geometry, else an area
 * property. Every answer cites IFC entity ids (#id) and GUIDs.
 */
const TYPES = {
  door: ['IFCDOOR', 'IFCDOORSTANDARDCASE'],
  window: ['IFCWINDOW', 'IFCWINDOWSTANDARDCASE'],
  wall: ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE'],
  column: ['IFCCOLUMN', 'IFCCOLUMNSTANDARDCASE'],
  beam: ['IFCBEAM', 'IFCBEAMSTANDARDCASE'],
  stair: ['IFCSTAIR'],
  slab: ['IFCSLAB', 'IFCSLABSTANDARDCASE'],
  space: ['IFCSPACE'],
  sanitary: ['IFCSANITARYTERMINAL', 'IFCFLOWTERMINAL'],
  light: ['IFCLIGHTFIXTURE', 'IFCFLOWTERMINAL'],
};
const L = (...w) => new RegExp(`(^|[^\\p{L}])(${w.join('|')})($|[^\\p{L}])`, 'iu');
const WORDS = [
  ['light', /light fixtures?|corpuri de iluminat|verlichtingsarmaturen|leuchten|luminarias|lampade|oprawy|armaturer|valgusti/i],
  ['sanitary', /sanitary|sanitaire|sanitär|sanitet|sanitaar|sanitari|sanitarios|sanitarne/i],
  ['door', L('doors?', 'døre?', 'uks', 'ust', 'uksi', 'deuren', 'türen', 'puertas', 'porte', 'uși', 'usi', 'drzwi')],
  ['window', L('windows?', 'vinduer', 'vindue', 'aken', 'akent', 'akna', 'ramen', 'fenster', 'ventanas', 'finestre', 'ferestre', 'okien', 'okna')],
  ['wall', L('walls?', 'vægge?', 'sein', 'seina', 'seinu', 'wanden', 'wände', 'muros', 'muri', 'pereți', 'pereti', 'ścian', 'ściany')],
  ['column', L('columns?', 'søjler?', 'post', 'posti', 'poste', 'kolommen', 'stützen', 'pilares', 'pilastri', 'colonne', 'stâlpi', 'stalpi', 'słupów', 'słupy')],
  ['beam', L('beams?', 'bjælker?', 'tala', 'talasid', 'balken', 'träger', 'vigas', 'travi', 'grinzi', 'belek', 'belki')],
  ['stair', L('stairs?', 'staircases?', 'trapper?', 'trepp', 'treppi', 'treppe', 'trappen', 'treppen', 'escaleras', 'scale', 'scări', 'scari', 'schodów', 'schody')],
  ['space', L('rooms?', 'spaces?', 'rum', 'ruumi', 'ruume', 'ruimtes', 'räume', 'locales', 'locali', 'încăperi', 'incaperi', 'pomieszczeń', 'pomieszczen')],
];
const COUNT = /how many|hvor mange|mitu|hoeveel|wie viele|cuál es el número|qual è il numero|care este numărul|^ile /i;
const MODEL = /\b(model|modellen|mudelis|modell|modelo|modello|modelul|modelu)\b/i;
const ROOM = L('room', 'rummet', 'ruumi', 'ruimte', 'raums', 'local', 'locale', 'pomieszczenia', 'încăperii');
const AREA = /area|areal|pind|vloeroppervlakte|grundfläche|superficie|powierzchnia|suprafa/i;

// Quoted spans: '…' (closing quote must end the span), „…“ / „…”, "…", «…».
const quoted = q => [...q.matchAll(/'(.+?)'(?=[\s,?.]|$)|„([^“”]+)[“”]|"([^"]+)"|«\s*([^»]+?)\s*»/g)].map(m => m.slice(1).find(Boolean).trim());
const ev = (m, e, detail) => ({ entityId: `#${e.id}`, guid: typeof e.args[0] === 'string' ? e.args[0] : null, kind: e.type, detail, quantitySources: (m.quantities.get(e.id) ?? []).map(q => ({ entityId: `#${q.entityId}`, name: q.name, value: q.value, kind: q.kind })) });
const ok = (answer, explanation, evidence, metric) => ({ evidenceLevel: 'source_observed', method: 'ifc.typed-entities-and-quantities/v1', status: 'supported', answer: String(answer), explanation, evidence, metric, inference: 'deterministic; no external model' });
const no = reason => ({ evidenceLevel: 'unavailable', method: 'ifc.typed-entities-and-quantities/v1', status: 'abstained', answer: null, explanation: reason, evidence: [], metric: null, inference: 'deterministic; no external model' });
const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

// Keep the quantity's optional unit through selection. Only a missing unit
// permits the project default. Invalid or ambiguous measurements must abstain.
const dimensions = new Map([
  ['Length', ['IFCQUANTITYLENGTH', 'LENGTHUNIT', 'METRE']],
  ['NetSideArea', ['IFCQUANTITYAREA', 'AREAUNIT', 'SQUARE_METRE']],
  ['NetFloorArea', ['IFCQUANTITYAREA', 'AREAUNIT', 'SQUARE_METRE']],
  ['NetVolume', ['IFCQUANTITYVOLUME', 'VOLUMEUNIT', 'CUBIC_METRE']],
]);
function quantity(m, e, names) {
  const qs = m.quantities.get(e.id) ?? [];
  for (const name of names) {
    const matches = qs.filter(q => q.name === name);
    if (!matches.length) continue;
    if (matches.length !== 1) return { value: null };
    const [hit] = matches;
    return { ...hit, source: hit.set + '/' + hit.name };
  }
  return null;
}
function toSI(m, q) {
  const dimension = dimensions.get(q.name);
  if (!dimension || q.kind !== dimension[0] || !Number.isFinite(q.value) || q.value < 0) return null;
  const [, kind, name] = dimension;
  const unit = q.unitDeclared ? siUnit(q.unit) : m.units[kind];
  if (unit?.kind !== kind || unit.name !== name) return null;
  const value = q.value * unit.factor;
  return Number.isFinite(value) ? value : null;
}

function spaceArea(m, s) {
  const q = quantity(m, s, ['NetFloorArea']);
  if (q) { const value = toSI(m, q); if (value != null) return { value, source: q.source }; return null; }
  const g = m.planArea(s);
  if (g != null && g > 0) return { value: g, source: 'measured plan area of the space body geometry', measured: true };
  const properties = (m.props.get(s.id) ?? []).filter(x =>
    /^(?:pindala|net.?area|nettoareal|area)$/i.test(String(x.name).replace(/^\d+_/, '')));
  if (properties.length !== 1) return null;
  const [p] = properties;
  if (p.nominalType !== 'IFCAREAMEASURE' || !Number.isFinite(p.value) || p.value <= 0) return null;
  const unit = p.unitDeclared ? siUnit(p.unit) : m.units.AREAUNIT;
  if (unit?.kind !== 'AREAUNIT') return null;
  const value = p.value * unit.factor;
  if (!Number.isFinite(value)) return null;
  return { value, source: p.set + '/' + p.name + ' (property)', citations: [
    ev(m, m.entities.get(p.entityId), 'Stored area property'),
    ev(m, m.entities.get(unit.entityId), 'Effective area unit'),
  ] };
}

/** IFC2X3 exports sanitary and light fixtures as IfcFlowTerminal; their type object tells which. */
function terminalKind(m, e) {
  if (e.type === 'IFCSANITARYTERMINAL') return 'sanitary';
  if (e.type === 'IFCLIGHTFIXTURE') return 'light';
  const t = m.typeOf?.get(e.id)?.type ?? '';
  return t.includes('SANITARY') ? 'sanitary' : t.includes('LIGHTFIXTURE') || t.includes('LAMP') ? 'light' : 'other';
}

export function answerIfc(m, question) {
  const rejected = questionRejection(question);
  if (rejected) return no(rejected);
  const q = question.toLowerCase();
  const propertyQuery = /^what is (?:the )?property ['"]([^'"]{1,100})['"] (?:of|on) (?:entity )?#(\d+)\??$/i.exec(question.trim());
  if (propertyQuery) {
    const entity = m.entities.get(Number(propertyQuery[2]));
    if (!entity) return no('That IFC entity does not exist.');
    const properties = (m.props.get(entity.id) ?? []).filter(p => String(p.name).toLowerCase() === propertyQuery[1].toLowerCase());
    if (properties.length !== 1 || !['string', 'number', 'boolean'].includes(typeof properties[0].value)) return no('The property is absent, ambiguous or not a scalar source value.');
    const p = properties[0];
    const value = p.value;
    return ok(String(value), `Literal stored property ${p.set}/${p.name}; units and semantics are not inferred.`,
      [ev(m, entity, `Entity #${entity.id}`), ...(m.entities.has(p.entityId) ? [ev(m, m.entities.get(p.entityId), `${p.set}/${p.name}`)] : [])], { type: 'text', value });
  }
  const [first, second] = quoted(question);
  const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const storeyOf = name => m.storeys.find(s => norm(s.name) === norm(name))?.e;
  const topLevel = kind => m.of(...TYPES[kind]).filter(e => !m.isPart?.has(e.id));
  // Whole-model counts use elements placed in the spatial structure; parts nested inside an
  // aggregate (e.g. stair components exported as IfcStair) are not separate objects.
  const elems = (kind, storey) => {
    let all = topLevel(kind);
    if (kind === 'sanitary' || kind === 'light') all = all.filter(e => terminalKind(m, e) === kind);
    if (storey) return all.filter(e => m.storeyOf.get(e.id) === storey);
    const placed = all.filter(e => m.storeyOf.has(e.id));
    return placed.length ? placed : all;
  };

  // Room area: "net floor area of the room 'LongName (Number)' on 'Storey'" (any language).
  if (ROOM.test(question) && AREA.test(q) && second && !/total|samlede|kõigi|totale|gesamte|łączna|útil total/i.test(q)) {
    const storey = storeyOf(second);
    if (!storey) return no(`Storey ${second} not found.`);
    const label = norm(first);
    const cands = elems('space', storey).filter(s => {
      const name = String(s.args[2] ?? '').trim(), long = String(s.args[7] ?? '').trim();
      return [`${long} (${name})`, `${name} (${long})`, long, name].some(x => norm(x) === label);
    });
    if (cands.length !== 1) return no(`Room ${first} on ${second} is ${cands.length ? 'ambiguous' : 'absent'}.`);
    const a = spaceArea(m, cands[0]);
    if (!a || !Number.isFinite(round(a.value, 2))) return no('No unambiguous supported room area.');
    const result = ok(`${round(a.value, 2)} m²`, `Space ${first}: ${a.source}.`, [ev(m, cands[0], `IfcSpace ${first}`)], { type: 'area', value: round(a.value, 2), unit: 'm²' });
    if (a.citations) result.evidence.push(...a.citations);
    if (a.measured) { result.evidenceLevel = 'geometry_measured'; result.method = 'ifc.space-plan-area/v1'; }
    return result;
  }

  const storeyName = !MODEL.test(q) && (first || second) ? (second ?? first) : null;
  const storey = storeyName ? storeyOf(storeyName) : null;
  if (storeyName && !storey) return no(`Storey ${storeyName} not found.`);
  const scope = storey ? `on ${storeyName}` : 'in the model';

  // Totals per storey (or model) from base quantities.
  const WALLS = /walls|vægge|sein|wanden|wände|muros|muri|pereți|ścian/;
  const totals = [
    [/(net floor area|nettoareal|netopõrandapind|vloeroppervlakte|grundfläche|superficie útil total|powierzchnia netto wszystkich|suprafața)/, 'space', ['NetFloorArea'], 'm²'],
    [/(length|længde|lengte|wie lang|longitud|lunghezza|lungime|długość)/, 'wall', ['Length'], 'm', WALLS],
    [/(net side area|nettosideareal|zijoppervlakte|seitenfläche|superficie lateral|powierzchnia boczna)/, 'wall', ['NetSideArea'], 'm²'],
    [/(net volume|nettovolumen|netto volume|netto-volumen|volumen neto|volume netto|objętość)/, 'wall', ['NetVolume'], 'm³', WALLS],
    [/(net volume|nettovolumen|netto volume|netto-volumen|volumen neto|volume netto|objętość)/, 'slab', ['NetVolume'], 'm³', /slabs|dæk|plader|vloeren|decken|bodenplatten|forjados|losas|solai|plăci|stropów|plaat/],
  ];
  if (!COUNT.test(q)) for (const [rx, kind, names, unit, also] of totals) {
    if (!rx.test(q) || (also && !also.test(q))) continue;
    // A missing storey must not hide an element from model-wide quantity
    // coverage. Every top-level candidate must contribute or the total abstains.
    const items = storey ? elems(kind, storey) : topLevel(kind);
    let sum = 0; const used = [], extra = new Map();
    for (const e of items) {
      const v = kind === 'space' ? spaceArea(m, e) : (x => x && { value: toSI(m, x), source: x.source })(quantity(m, e, names));
      if (v && Number.isFinite(v.value)) {
        sum += v.value;
        used.push(e);
        for (const cite of v.citations ?? []) extra.set(cite.entityId, cite);
      }
    }
    if (!used.length) return no(`No stored ${names.join('/')} quantities ${scope}.`);
    if (used.length !== items.length) return no(`Incomplete ${names.join('/')} coverage: ${used.length} of ${items.length} elements have valid quantities and units.`);
    const v = round(sum, 3);
    if (!Number.isFinite(v)) return no('Aggregate outside the supported numeric range.');
    const result = ok(`${v} ${unit}`, `Sum of ${names.join('/')} over ${used.length} of ${items.length} ${kind} elements ${scope}.`,
      [...used.map(e => ev(m, e, kind)), ...extra.values()], { type: unit === 'm' ? 'length' : unit === 'm³' ? 'volume' : 'area', value: v, unit });
    result.evidenceLevel = 'derived'; result.method = 'ifc.complete-quantity-aggregate/v1';
    return result;
  }

  // Counts per storey or for the whole model.
  if (COUNT.test(q)) {
    const kind = WORDS.find(([, rx]) => rx.test(question))?.[0];
    if (!kind) return no('Unsupported element class.');
    const items = elems(kind, storey);
    return ok(items.length, `${items.length} ${kind} elements (${TYPES[kind].join('/')}) ${scope}.`, items.map(e => ev(m, e, kind)), { type: 'count', value: items.length, unit: kind });
  }
  return null;
}

/** ifc_models floor-plan PDFs/SVGs `<model>_plan-…` are renderings of `<model>.ifc`. */
export const ifcSiblingOf = path => path.endsWith('.ifc') ? path : path.replace(/_plan-[^/]*\.(pdf|svg)$/i, '.ifc');
