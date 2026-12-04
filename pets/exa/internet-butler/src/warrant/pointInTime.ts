/**
 * Official point-in-time legal text.
 *
 * A live page can change after a warrant is signed; Exa's snapshotAsOf is best-effort. Official
 * point-in-time endpoints are different: the text of a provision as it stood on a past date never
 * changes, so a quote pinned to such a URL can be re-checked by the receiver against exactly the same
 * version. They also answer the temporal question directly: which amount applied on the date of the
 * flight, the dismissal or the sale (bench/timelaw: date-blind checking accepts 9 % of historically
 * true claims; point-in-time checking 100 %).
 *
 *   eCFR versioner          https://www.ecfr.gov/api/versioner/v1/full/{date}/title-{t}.xml?part={p}&section={s}
 *   legislation.gov.uk      https://www.legislation.gov.uk/{type}/{year}/{number}/{section path}/{date}/data.xml
 *   EUR-Lex (CELLAR)        http://publications.europa.eu/resource/celex/0{YYYY}{T}{NNNN}-{YYYYMMDD} (consolidated
 *                           version applicable on that date, found by SPARQL); no silent fallback to the base act
 */
export type OfficialRef =
  | { source: "ecfr"; title: number; part: number | string; section: string }
  | { source: "ukleg"; path: string }
  | { source: "eurlex"; celex: string; article?: string };

export function validLawDate(date: unknown): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000")) return false;
  const n = new Date(date+"T00:00:00Z");
  return Number.isFinite(n.getTime()) && n.toISOString().slice(0,10) === date;
}
export function cellarBaseCelex(url: string): string | null {
  const m = url.match(/^https?:\/\/publications\.europa\.eu\/resource\/celex\/(?:3(\d{4}[A-Z]\d{4})|0(\d{4}[A-Z]\d{4})-\d{8})$/);
  return m ? "3"+(m[1]??m[2]) : null;
}
export function sameCellarVersion(a:string,b:string):boolean {
  return cellarBaseCelex(a)!==null && cellarBaseCelex(b)!==null && a.replace(/^http:/,"https:")===b.replace(/^http:/,"https:");
}
export function pointInTimeUrl(ref: OfficialRef, date: string): string {
  if (!validLawDate(date)) throw new Error("date must be a real YYYY-MM-DD calendar date");
  if (ref.source === "eurlex") throw new Error("EUR-Lex needs the consolidated version list: use eurlexUrlOn()");
  return ref.source === "ecfr"
    ? `https://www.ecfr.gov/api/versioner/v1/full/${date}/title-${ref.title}.xml?part=${ref.part}&section=${encodeURIComponent(ref.section)}`
    : `https://www.legislation.gov.uk/${ref.path.replace(/^\/|\/$/g, "")}/${date}/data.xml`;
}

/** Is this URL an official point-in-time endpoint (and therefore immutable for past dates)? */
export function isPointInTimeUrl(url: string): boolean {
  return /^https?:\/\/publications\.europa\.eu\/resource\/celex\/[03]\d{4}[A-Z]\d{4}(-\d{8})?$/.test(url) || /^https:\/\/www\.ecfr\.gov\/api\/versioner\/v1\/full\/\d{4}-\d{2}-\d{2}\//.test(url) || /^https:\/\/www\.legislation\.gov\.uk\/.+\/\d{4}-\d{2}-\d{2}\/data\.xml$/.test(url);
}

/**
 * The date a pinned official URL speaks for. eCFR and legislation.gov.uk name the exact date ("exact");
 * a CELLAR consolidated version names the date it took effect, so it covers that date and later ("from").
 * The act as adopted (base CELEX) carries no date.
 */
export function pointInTimeDate(url: string): { date: string; kind: "exact" | "from" } | null {
  if (!isPointInTimeUrl(url)) return null;
  let m = url.match(/ecfr\.gov\/api\/versioner\/v1\/full\/(\d{4}-\d{2}-\d{2})\//) ?? url.match(/legislation\.gov\.uk\/.+\/(\d{4}-\d{2}-\d{2})\/data\.xml$/);
  if (m) return { date: m[1]!, kind: "exact" };
  m = url.match(/celex\/0\d{4}[A-Z]\d{4}-(\d{4})(\d{2})(\d{2})$/);
  return m ? { date: `${m[1]}-${m[2]}-${m[3]}`, kind: "from" } : null;
}

/** Text of an official XML response: legislation.gov.uk keeps the law in <Body>/<Schedules> (<EUBody> for retained EU law), eCFR in the section. */
export function officialText(url: string, xml: string): string {
  const scope = url.includes("legislation.gov.uk") ? (xml.match(/<(Body|EUBody|Schedules)[\s>][\s\S]*<\/(Body|EUBody|Schedules)>/)?.[0] ?? "") : xml;
  return scope
    .replace(/<(CommentaryRef|FootnoteRef)[^>]*\/>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#163;|&pound;/g, "£").replace(/&#x2019;|&#8217;/g, "’")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type RawFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** A FetchFn for the compiler and the receiver: point-in-time URLs come back as plain official text. */
export function officialFetch(raw: RawFetch = fetch, fallback?: (url: string) => Promise<string>): (url: string) => Promise<string> {
  return async (url) => {
    if (!isPointInTimeUrl(url)) {
      if (!fallback) throw new Error(`not an official point-in-time URL: ${url}`);
      return fallback(url);
    }
    const eu = cellarBaseCelex(url) !== null;
    // Legacy warrants used http CELLAR identifiers; fetch their exact version over HTTPS.
    const target = eu ? url.replace(/^http:/, "https:") : url;
    // Keep redirect admission inside the official publisher boundary. A
    // redirect is not itself proof of a document's identity or version.
    const allowed = (next: URL) => next.protocol === "https:" && !next.username && !next.password && !next.port &&
      (eu ? ["publications.europa.eu", "eur-lex.europa.eu", "op.europa.eu"].includes(next.hostname) :
       next.pathname === new URL(target).pathname && next.search === new URL(target).search &&
       next.hostname.replace(/^www\./, "") === new URL(target).hostname.replace(/^www\./, ""));
    const request = async (accept?: string) => {
      let next = new URL(target);
      for (let hop = 0; hop <= 4; hop++) {
        if (!allowed(next)) throw Error("official document redirect outside authority");
        const r = await raw(next.href, { redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "user-agent": "internet-butler-warrant/0.1", "accept-encoding": "gzip", ...(accept ? { accept, "accept-language": "eng" } : {}) } });
        if (r.url && !allowed(new URL(r.url))) throw Error("official document returned by unexpected authority");
        if (![301,302,303,307,308].includes(r.status)) return r;
        const location = r.headers.get("location");
        await r.body?.cancel();
        if (!location || hop === 4) throw Error("official document redirect unresolved");
        next = new URL(location, next);
      }
      throw Error("official document redirect unresolved");
    };
    // Official endpoints rate-limit (eCFR answers 429 under load): wait as told, or back off, up to 3 times.
    const get = async (accept?: string) => {
      for (let i = 0; ; i++) {
        const r = await request(accept);
        if ((r.status !== 429 && r.status < 500) || i >= 3) return r;
        const wait = Number(r.headers?.get?.("retry-after")) * 1000 || 1000 * 2 ** i;
        await new Promise((res) => setTimeout(res, Math.min(wait, 15_000)));
      }
    };
    let res = await get(eu ? "application/xhtml+xml" : undefined);
    // CELLAR serves newer acts as XHTML and older ones as HTML only.
    if (eu && res.status === 404) res = await get("text/html");
    // HTTP 202 often means an interstitial/pending document, not legal text.
    if (res.status !== 200) throw new Error(`${res.status} from ${url}`);
    const reader = res.body?.getReader();
    if (!reader) throw Error("official legal text unavailable");
    const decoder = new TextDecoder("utf-8", {fatal:true});
    let xml = "", bytes = 0;
    try {
      while (true) {
        const {done,value} = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 16 * 1024 * 1024) throw Error("official document size limit");
        xml += decoder.decode(value,{stream:true});
      }
      xml += decoder.decode();
    } finally { await reader.cancel().catch(()=>{}); }
    const body = officialText(url, xml);
    if (!body.trim() || /^(?:access denied|request blocked|checking your browser|just a moment|service unavailable)(?:\b|\s)/i.test(body))
      throw Error("official legal text unavailable");
    return body;
  };
}

// Point-in-time texts never change, and a version list changes at most daily: memoise per fetch function,
// so one Then · Now · Next answer does not ask the same endpoint three times. Failures are not kept.
const memo = new WeakMap<RawFetch, Map<string, { at: number; p: Promise<unknown> }>>();
function remember<T>(raw: RawFetch, key: string, ttlMs: number, make: () => Promise<T>): Promise<T> {
  let m = memo.get(raw);
  if (!m) memo.set(raw, (m = new Map()));
  const hit = m.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.p as Promise<T>;
  const p = make();
  m.set(key, { at: Date.now(), p });
  if (m.size > 64) m.delete(m.keys().next().value!);
  p.catch(() => m!.delete(key));
  return p;
}

/** Consolidated versions of an EU act (base CELEX like 32016R0679), oldest first, from the CELLAR SPARQL endpoint. */
export function eurlexVersions(celex: string, raw: RawFetch = fetch): Promise<Array<{ celex: string; date: string }>> {
  return remember(raw, `versions:${celex}`, 3_600_000, () => eurlexVersionsUncached(celex, raw));
}
type Binding = Record<string, {value:string}|undefined>;
const prefix = "PREFIX cdm: <http://publications.europa.eu/ontology/cdm#> ";
function baseSuffix(celex:string):string {
  const m=celex.match(/^3(\d{4}[A-Z]\d{4})$/);
  if(!m)throw Error("base CELEX expected");
  return m[1]!;
}
async function bindings(q:string,raw:RawFetch):Promise<Binding[]>{
  const res=await raw("https://publications.europa.eu/webapi/rdf/sparql?query="+encodeURIComponent(prefix+q),{headers:{accept:"application/sparql-results+json"},signal:AbortSignal.timeout(15000),redirect:"error"});
  if(res.status!==200)throw Error("CELLAR metadata unavailable (HTTP "+res.status+")");
  const d=await res.json();
  if(!Array.isArray(d?.results?.bindings))throw Error("CELLAR metadata malformed");
  return d.results.bindings;
}
function metadataDate(v:unknown):string{
  if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}(?:Z|[+-]\d{2}:\d{2})?$/.test(v)||!validLawDate(v.slice(0,10)))throw Error("CELLAR invalid date");
  return v.slice(0,10);
}
async function eurlexVersionsUncached(celex:string,raw:RawFetch):Promise<Array<{celex:string;date:string}>>{
  const s=baseSuffix(celex);
  const rows=await bindings('SELECT DISTINCT ?celex ?date WHERE { ?w cdm:resource_legal_id_celex ?celex . FILTER(STRSTARTS(STR(?celex), "0'+s+'-")) OPTIONAL { ?w cdm:act_consolidated_date ?date } } ORDER BY ?celex',raw);
  const versions=new Map<string,string>();
  for(const row of rows){
    const id=row.celex?.value;
    if(typeof id!=="string"||!new RegExp("^0"+s+"-\\d{8}$").test(id))throw Error("foreign or malformed CELLAR version");
    const d=id.slice(-8),date=metadataDate(d.slice(0,4)+"-"+d.slice(4,6)+"-"+d.slice(6));
    if(row.date&&metadataDate(row.date.value)!==date)throw Error("conflicting CELLAR version date");
    versions.set(id,date);
  }
  return [...versions].map(([celex,date])=>({celex,date})).sort((x,y)=>x.date.localeCompare(y.date));
}
type Validity={from:string;through?:string;changed:boolean};
function eurlexValidity(celex:string,raw:RawFetch):Promise<Validity>{
  baseSuffix(celex);
  return remember(raw,"validity:"+celex,300000,async()=>{
    const rows=await bindings('SELECT DISTINCT ?entry ?application ?end ?inForce ?changed WHERE { ?w cdm:resource_legal_id_celex ?id . FILTER(STR(?id) = "'+celex+'") OPTIONAL { ?w cdm:resource_legal_date_entry-into-force ?entry } OPTIONAL { ?w cdm:resource_legal_date_application ?application } OPTIONAL { ?w cdm:resource_legal_date_end-of-validity ?end } OPTIONAL { ?w cdm:resource_legal_in-force ?inForce } BIND(EXISTS { { ?a cdm:resource_legal_amends_resource_legal ?w } UNION { ?w cdm:resource_legal_amended_by_resource_legal ?a } UNION { ?a cdm:resource_legal_corrects_resource_legal ?w } UNION { ?w cdm:resource_legal_corrected_by_resource_legal ?a } } AS ?changed) }',raw);
    if(!rows.length||rows.some(r=>!r.entry||!r.inForce||!r.changed))throw Error("CELLAR validity incomplete");
    const bool=(v:string)=>{if(v==="true"||v==="1")return true;if(v==="false"||v==="0")return false;throw Error("CELLAR invalid boolean")};
    const starts=rows.flatMap(r=>[metadataDate(r.entry!.value),...(r.application?[metadataDate(r.application.value)]:[])]).sort(),ends=[...new Set(rows.filter(r=>r.end).map(r=>metadataDate(r.end!.value)))];
    const force=new Set(rows.map(r=>bool(r.inForce!.value))),changed=new Set(rows.map(r=>bool(r.changed!.value)));
    if(force.size!==1||changed.size!==1||ends.length>1||(ends.length&&rows.some(r=>!r.end))||(rows.some(r=>r.application)&&rows.some(r=>!r.application)))throw Error("CELLAR validity conflicts");
    const from=starts.at(-1)!,through=ends[0];
    if((!([...force][0])&&(!through||through==="9999-12-31"))||(through&&through<from))throw Error("CELLAR validity interval not established");
    return {from,through,changed:[...changed][0]!};
  });
}
/** Reviewed negative guards, never positive authorization or a fallback for
 * missing CELLAR metadata. For staged application the latest general/partial
 * application date is deliberately conservative until the receiver can prove
 * article-level applicability. Source: official EUR-Lex acts, cited below.
 */
export const EU_NEGATIVE_BOUNDARIES: Readonly<Record<string,Readonly<{notBefore?:string;through?:string;source:string}>>> = Object.freeze({
  "32004R0261": Object.freeze({notBefore:"2005-02-17",source:"https://eur-lex.europa.eu/eli/reg/2004/261/oj/eng"}), // Art. 19
  "32016R0679": Object.freeze({notBefore:"2018-05-25",source:"https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng"}), // Art. 99
  "32021R0782": Object.freeze({notBefore:"2025-06-07",source:"https://eur-lex.europa.eu/eli/reg/2021/782/oj/eng"}), // Art. 41: some provisions apply from 2023
  "32007R1371": Object.freeze({through:"2023-06-06",source:"https://eur-lex.europa.eu/eli/reg/2021/782/oj/eng"}), // Art. 40
});
/** Conservative metadata-based selection, not article-level legal advice or proof of authentic OJ text. */
export async function eurlexUrlOn(celex:string,date:string,raw:RawFetch=fetch):Promise<string>{
  const s=baseSuffix(celex);
  if(!validLawDate(date))throw Error("invalid law date");
  if(date<s.slice(0,4)+"-01-01")throw Error("404 not in force: act not adopted");
  if(date>new Date().toISOString().slice(0,10))throw Error("future applicability not established");
  const bound=EU_NEGATIVE_BOUNDARIES[celex];
  if(bound&&((bound.notBefore&&date<bound.notBefore)||(bound.through&&date>bound.through)))throw Error("404 not in force or applicability not established by reviewed temporal boundary");
  const [versions,validity]=await Promise.all([eurlexVersions(celex,raw),eurlexValidity(celex,raw)]);
  if(date<validity.from||(validity.through&&date>validity.through))throw Error("404 not in force on event date");
  const selected=versions.filter(v=>v.date<=date).at(-1);
  // Never substitute adopted text on outage or when the version history indicates changes.
  if(!selected&&(versions.length||validity.changed))throw Error("no proven applicable consolidation; review required");
  return "https://publications.europa.eu/resource/celex/"+(selected?.celex??celex);
}
export async function lawOn(ref:OfficialRef,date:string,raw:RawFetch=fetch):Promise<{url:string;date:string;text:string}>{
  const url=ref.source==="eurlex"?await eurlexUrlOn(ref.celex,date,raw):pointInTimeUrl(ref,date);
  let text=await remember(raw,"text:"+url,3600000,()=>officialFetch(raw)(url));
  if(!text.trim())throw Error("official legal text unavailable");
  if (ref.source === "eurlex" && ref.article) {
    if (!/^\d+[a-z]?$/i.test(ref.article)) throw Error("invalid article");
    // Keep the article: from its heading ("Article 7 Right to compensation", not a cross-reference such as
    // "in accordance with Article 7, unless") to the next article heading.
    const heading = (n: string) => new RegExp(`\\bArticle ${n}\\s+(?!of\\b)(?=[A-Z])`, "g");
    const starts = [...text.matchAll(heading(ref.article))].map((m) => m.index!);
    const i = starts.find((k) => !/\b(with|under|to|in|of|and)\s*$/i.test(text.slice(Math.max(0, k - 20), k))) ?? starts[0];
    if (i === undefined) throw Error("requested EU article not found; review required");
    if (i !== undefined) {
      const next = text.slice(i + 12).search(/\bArticle \d+[a-z]?\s+(?!of\b)(?=[A-Z])/);
      text = text.slice(i, next >= 0 ? i + 12 + next : undefined);
    }
  }
  return { url, date, text };
}
