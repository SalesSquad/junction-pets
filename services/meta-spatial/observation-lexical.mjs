/**
 * Bounded lexical residual for the existing synthetic packing observation
 * transport. This is NOT a general translator, SAM prompt rewrite, provider
 * authorization, physical identity proof or learned model. No fuzzy prefix,
 * edit distance, substring fallback, or implicit first track.
 *
 * The three known packing labels are the existing public camera-bag fixture
 * concepts. Only explicitly enumerated singular forms are recognized; other
 * observed labels can match an exact full word sequence only.
 */
const forms=Object.freeze({
  camera:Object.freeze(['camera','kamera','kameran','kameraa','kamerani','kamerasi','kameransa','kameralla','kamerasta','kameralle']),
  microphone:Object.freeze(['microphone','mikrofoni','mikrofon','mikrofonin','mikrofonia','mikrofonini','mikrofonisi','mikrofoninsa','mikrofonen']),
  charger:Object.freeze(['charger','laturi','laturin','laturia','laturini','laturisi','laturinsa','laturilla','laturista','laddare','laddaren'])
});
const conceptByForm=new Map(Object.entries(forms).flatMap(([concept,words])=>words.map(word=>[word,concept])));

// Narrow context vocabulary for the packing task, not a language-wide stemmer.
// Unknown modifiers, nouns, negation, conjunction and relational language are
// intentionally unsupported; abstention is preferable to a wrong candidate.
const contextWords=new Set([
  'pack','put','take','check','find','bring','locate','the','a','an','my','your','our','own',
  'please','in','into','bag','now','along','me','it','away','today','carry',
  'pakkaa','laita','ota','etsi','löydä','tarkista','tuo','mukaan','laukkuun','reppuun','nyt',
  'kiitos','ole','hyvä','minun','oma','oman','omaa','omaan','sinun','mukaani','mukaasi','talteen',
  'packa','lägg','ta','hitta','kontrollera','min','mitt','din','ditt','den','det','en','ett',
  'i','väskan','ner','med','mig','nu','tack','vänligen'
]);
const allowedChars=/^[\p{L}\p{M}\s.,!?-]+$/u;
const id=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
function tokens(value) {
  if(typeof value!=='string' || value.length===0 || value.length>160 || !allowedChars.test(value))return null;
  const words=value.normalize('NFC').toLowerCase().match(/\p{L}[\p{L}\p{M}]*/gu);
  return words && words.length>0&&words.length<=32?words:null;
}
function sequence(words,needle) {
  if(!needle||needle.length>words.length)return [];
  const starts=[];
  for(let i=0;i<=words.length-needle.length;i++)
    if(needle.every((word,j)=>word===words[i+j]))starts.push(i);
  return starts;
}
function recognizedLabel(words) {
  return words.length===1 ? conceptByForm.get(words[0])??null : null;
}

/**
 * Return one visible track candidate or null. Both comparator modes share
 * the conservative context, duplicate and focus fences. literal uses only
 * exact label token equality; residual adds the small closed singular-form map.
 * Call only after the existing observation request/context admission.
 */
export function selectSyntheticLexicalTrack({task,tracks,focusTrackId}={}, {mode='residual'}={}) {
  if(!['literal','residual'].includes(mode)||!Array.isArray(tracks)||tracks.length>8||
     (focusTrackId!==null&&focusTrackId!==undefined&&(typeof focusTrackId!=='string'||!id.test(focusTrackId))))return null;
  const words=tokens(task?.nextStep?.label);
  if(!words)return null;
  const concepts=words.map(word=>conceptByForm.get(word)).filter(Boolean);
  if(concepts.length>1)return null;
  const seen=new Set(),matches=[];
  for(const track of tracks) {
    if(!track||typeof track.trackId!=='string'||!id.test(track.trackId)||seen.has(track.trackId))return null;
    seen.add(track.trackId);
    const labelWords=tokens(track.label);
    if(!labelWords)continue;
    const labelConcept=recognizedLabel(labelWords);
    let spans;
    if(mode==='residual'&&labelConcept&&concepts.length===1&&concepts[0]===labelConcept)
      spans=words.flatMap((word,i)=>conceptByForm.get(word)===labelConcept?[{start:i,length:1}]:[]);
    else spans=sequence(words,labelWords).map(start=>({start,length:labelWords.length}));
    if(spans.length!==1)continue;
    const {start,length}=spans[0];
    const outside=words.filter((_,i)=>i<start||i>=start+length);
    if(!outside.every(word=>contextWords.has(word)))continue;
    matches.push(track);
  }
  if(matches.length!==1 || focusTrackId!=null&&matches[0].trackId!==focusTrackId)return null;
  return matches[0];
}
