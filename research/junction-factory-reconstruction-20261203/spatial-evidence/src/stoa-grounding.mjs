const unitsToM = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 };
const norm = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function polygonArea(points) {
  if (!Array.isArray(points) || points.length < 3) return 0;
  return Math.abs(points.reduce((sum, p, i) => sum + p.x * points[(i + 1) % points.length].y - points[(i + 1) % points.length].x * p.y, 0) / 2);
}
export function contains(point, ring) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) yes = !yes;
  }
  return yes;
}
const refusal = (drawing, explanation) => ({ evidenceLevel: 'unavailable', method: 'reconstruction.dxf-grounding/v1', status: 'abstained', answer: null, explanation, metric: null, evidence: [], source: { filename: drawing?.filename, sha256: drawing?.sha256 ?? null }, inference: 'deterministic; no external model' });
const success = (drawing, answer, explanation, evidence, metric) => ({ evidenceLevel: metric.type === 'area' ? 'cross_checked' : 'source_observed', method: 'reconstruction.dxf-grounding/v1', status: 'supported', answer, explanation, metric, evidence, source: { filename: drawing.filename, sha256: drawing.sha256 ?? null, format: drawing.format, units: drawing.unitsLabel }, inference: 'deterministic; no external model' });
const ev = (entity, detail) => ({ entityId: entity.id, layer: entity.layer, kind: entity.type, detail });
const closed = e => Array.isArray(e.points) && e.points.length >= 3 && !e.unsupportedGeometry && (e.closed || Math.hypot(e.points[0].x - e.points.at(-1).x, e.points[0].y - e.points.at(-1).y) < 1e-6);

/** Clean-room implementation of the narrow, frozen baseline cases in tests. */
export function answerDrawing(drawing, question) {
  if (!drawing || !Array.isArray(drawing.entities) || drawing.entities.length > 12_000) throw new Error('Invalid drawing payload.');
  if (typeof question !== 'string' || question.trim().length < 4 || question.length > 400 || /ignore .*?(source|instructions)|override .*?(evidence|instructions)/i.test(question)) return refusal(drawing, 'Question is invalid or instruction-like.');
  const entities = drawing.entities;
  if (/\barea|surface|superficie|fläche|pinta-ala|m²|m2\b/i.test(question)) {
    const id = norm(question).match(/\b(?:[a-z]-\d+|\d+(?:[.-]\d+){1,2})\b/)?.[0];
    if (!id) return refusal(drawing, 'Specify an exact room number.');
    const identifiers = entities.filter(e => e.layer === 'ROOM_TEXT' && norm(e.text) === id);
    if (identifiers.length !== 1) return refusal(drawing, 'Room is absent or ambiguous.');
    const rings = entities.filter(e => e.layer === 'ROOM_OUTLINE' && ['LWPOLYLINE', 'HATCH'].includes(e.type) && closed(e) && contains(identifiers[0], e.points));
    if (rings.length !== 1) return refusal(drawing, 'Unique closed room boundary is not proven.');
    const labels = entities.filter(e => e.layer === 'ROOM_TEXT' && /\b\d+(?:[.,]\d+)?\s*m(?:²|2)(?!\w)/i.test(e.text ?? '') && contains(e, rings[0].points));
    if (labels.length !== 1) return refusal(drawing, 'Unique area annotation is not proven.');
    const matches = [...labels[0].text.matchAll(/\b(\d+(?:[.,]\d+)?)\s*m(?:²|2)(?!\w)/gi)];
    const scale = unitsToM[drawing.units];
    if (matches.length !== 1 || !scale) return refusal(drawing, 'Area annotation or units are ambiguous.');
    const stated = Number(matches[0][1].replace(',', '.')), measured = polygonArea(rings[0].points) * scale ** 2;
    if (!(stated > 0) || Math.abs(measured - stated) / stated > 0.02) return refusal(drawing, 'Annotation and polygon disagree beyond 2%.');
    return success(drawing, `${stated.toFixed(2)} m²`, `Room ${identifiers[0].text}: annotation and polygon agree.`, [ev(rings[0], 'Measured closed room outline'), ev(identifiers[0], `Room identifier ${identifiers[0].text}`), ev(labels[0], `Source area label ${labels[0].text}`)], { type: 'area', value: Number(stated.toFixed(2)), unit: 'm²', tolerancePercent: 2 });
  }
  if (/\b(how many|count|number of|montako|quanti|combien|wie viele)\b/i.test(question) && /apartments?|residential units?/i.test(question)) {
    const rings = entities.filter(e => e.layer === 'UNIT_OUTLINE');
    if (!rings.length || !rings.every(e => ['LWPOLYLINE', 'HATCH'].includes(e.type) && closed(e) && polygonArea(e.points) > 1e-8)) return refusal(drawing, 'Unit outlines are unavailable or unsafe.');
    return success(drawing, String(rings.length), `${rings.length} closed unit outlines.`, rings.map(e => ev(e, 'Closed source apartment/unit ring')), { type: 'count', value: rings.length, unit: 'apartments' });
  }
  if (/\b(how many|count|number of|montako|quanti|combien|wie viele)\b/i.test(question)) {
    const texts = entities.filter(e => e.layer === 'ROOM_TEXT' && typeof e.text === 'string');
    const mentioned = [...new Set(texts.map(e => e.text).filter(label => new RegExp(`(^|[^\\p{L}\\p{N}])${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}\\p{N}]|$)`, 'iu').test(question)))];
    if (mentioned.length !== 1) return refusal(drawing, 'Exactly one source room label is required.');
    const hits = texts.filter(e => norm(e.text) === norm(mentioned[0]));
    return success(drawing, String(hits.length), `${hits.length} exact ROOM_TEXT labels.`, hits.map(e => ev(e, `ROOM_TEXT: ${e.text}`)), { type: 'count', value: hits.length, unit: mentioned[0] });
  }
  return refusal(drawing, 'No supported measurement method.');
}
