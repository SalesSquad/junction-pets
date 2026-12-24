/** Does the portfolio already have this, and which row says so?
 *
 * One row is one declared capability, one source pointer or one repository.
 * A question matches when a single row covers enough of its words, weighted by
 * how rare each word is in the portfolio. Counting any shared word made
 * "SAP S4HANA connector" look like a hit because many rows say "connector".
 * Lexical and advisory: no model, no network, no claim that anything runs. */

export type AnswerRow = {
  /** Names that identify the row by themselves: its id, or a repository's names. */
  names: readonly string[];
  text: string;
};
export type RankedRow = { row: number; score: number; missing: string[]; covered: boolean };

/** A row answers when it covers this share of the question, or when it covers a third
 * of a long question with words that hardly meet by chance (exp(-15) for one row).
 * On the live catalogue of 24 Dec 2026 none of 40 questions about things nobody has
 * passed at 0.55 and one did at 0.50. Of 80 questions with a declared answer, 11 get
 * a no at 0.55 and 16 at 0.60. */
const COVERED = 0.55, COVERED_LONG = 0.33, INFORMATION = 15;

const STOP = new Set((
  "a an the and or of for to in on at by with from into over as is are was were be been being do does did we our us you your " +
  "i my me it its this that these those there here what which who whose where when why how can could should would may might must " +
  "will shall not no any some all each every only own already have has had need needs want use uses used using get gets find finds " +
  "make makes made show give new existing one two up off so such than then also via per without within between about if but them " +
  "they their he she after before while still always never ever same " +
  "onko meillä meidän meiltä oma omat oman omaa omia eli ja tai joka jotka jonka missä mistä mihin mikä mitkä miten kuinka mitä kuka " +
  "koko kaikki jo on ovat ole olla oleva olevat olemassa olevan että kun jos niin myös sekä eri usea useita usealla useiden jokin " +
  "jonkin tämä tää se ne sen niiden sitä voi voiko saa saako pitää haluan tarvitsen löytyy löytyykö käyttää tehdä tekee tehty uusi " +
  "uudet uuden vain kanssa ilman varten kautta mukaan ei eivät mutta vaan kuin sitten vielä aina " +
  "tehdään tekevät teemme olemme olen tulee tuli ennen jälkeen aikana perusteella avulla siitä niitä näiden nämä").split(" "));

/** Words that agents use for the same thing. */
const SAME = ["repo repository", "catalog catalogue", "kubernetes k8s uks", "auth authentication", "doc documentation",
  "database db postgres", "config configuration", "send sent", "build built", "write written", "color colour", "mail email", "app application", "site website"];

/** Finnish word beginnings and the English words that manifests use for them.
 * Manifests are written in English and the owner also asks in Finnish. A key
 * matches the start of a word or of a part of a compound, so endings need no
 * rules. A key without a translation is a part that carries no meaning alone. */
const FINNISH = `
aika,aja:time aikaleima:timestamp aikataul,ajastu:schedule,timer aikavyöhyk:timezone aineisto:dataset,data,asset ajo,ajami:run,job
allekirj:signed,signature alusta:platform animaatio:animation arkisto:archive artefakt:artifact arvio:evaluate,review,eval asenn:install
asetu:settings,configuration asiakas,asiakka:client,customer asiakirj:document asunto,asunno:property,listing,home automaat:automation,automatic,auto
avain,avaim:key,credential avoin,avoim:open brändi:brand duplika,kaksoiskappal:duplicate,dup,copy ehdotu:proposal ennust:forecast,prediction
epäonnist:fail,failure eriste,eristy:isolated,sandbox esikats:preview esimerk:example esity:presentation etsi:search,find,discovery galleri:gallery
haara:branch hahmo:character hakemisto:directory,index haku,haun,hakemi:search,discovery,find hallin:manage,control,admin henkilö:person,people
hinta,hinna:price,cost historia:history,log hoiva:care huolto,huolla:maintenance huone:room hyväksy:approve,approval,accept hälyt:alert,alarm
identiteet:identity ikoni,kuvake:icon ilmoitu:notification,listing,alert indeksi:index inventaario:inventory istunto,istunno:session itse:self
jaettu,jaka:shared,share,split jono:queue jousi:spring julkais:publish,release,deploy julki:public juurisyi,juurisyy:cause,root järjest:sort,order
järjestelm:system jäädy:frozen kaatu:crash,down,failed kaista:lane kalenteri:calendar kalusto:fleet kamera:camera kanava:channel kappale:copy,piece
kartta,karta:map katalogi:catalog katselm:review katto:limit,cap kauppa,kaupa:shop,store,commerce kehity,kehitt:develop,development kello:clock,time
kerä,keruu:collect keskiarvo:mean,average keskustel:conversation,chat ketju:chain kieli,kiele:language kiinteistö:property,estate,listing
kiintiö:quota,limit,budget kilpailij:competitor kilpailu:race,competition kirjasto:library kirjautu:login,auth klipp:clip koe,kokeil:experiment,trial
kohde,kohte:target,property,detail kohtai: kokous,kokouk:meeting komento,komenno:command komponent:component kone,konei:machine,host konteksti:context
koodi:code korja:repair,heal,fix kortti,korti:card koulu:school koulutt:training kouluttam,koulutu:training kriitti:critical kuitti,kuiti:receipt
kumppani:companion,partner kuorm:load kustannu:cost,budget kuva,kuvi:image,picture kuvakaappau:screenshot kuvaus,kuvauk:description
kyky,kyvyk,kyvy:capability kysely,kysym:query,question käynnist:start,launch käyttäj:user käyttöliittym:ui,interface käyttöönot:deploy,deployment
käytäntö,käytännö:policy käännö,kääntä:translation,compile,build laajennu,lisäos:extension,plugin laatu,laadu:quality laite,laitte:device
lapsi,lapse:child laske,laskin:compute,calculate liike,liikke:motion lomak:form luettelo:catalog,list lukit:lock luonno:draft
luonti,luomi:create,generate luovut:handoff lupa,luvan,luvat:permission,grant,access lähde,lähte:source lähet:send,dispatch maailma:world
maksu,maksa:payment malli:model mallipohj:template metatie:metadata mitta,mittau:measure,benchmark mobiili:mobile,ios moottor:engine
muisti,muisto:memory muistiinpan:note muistutu:reminder muokka:edit muoto,muodo:format,shape musiik:music muunno,muunt:convert,conversion,transform
muutos,muutok,muuttu:change negatiivi:negative neuvosto:council nimi,nime:name nopeu:speed,performance näkym:view näyttö,näytö:screen,evidence
ohjau:control ohje:guide,docs ohjelm:program,software oikeu,valtuu:permission,authority omistaj:owner opas,oppaa:guide,docs opettaj:teacher,tutor
oppi,oppim:learning,learn oppila:learner,student osa,osie:part,component osaam:skill otsik:header,title paikalli:local paket:package palaute:feedback
palautu,palauta:restore,recovery,recover palvelin,palvelim:server,service palvelu:service paperi:paper paran:heal,improve peli,pele:game perhe:family
piirt,piirr:draw,render pilvi,pilve:cloud pituu:length pohja,pohji:template,base poist:delete,remove,clean polku,polu:path portti,porti:gate,port
positiivi:positive posti:mail projekt:project prosessi:process puhe:speech,voice puhelin,puhelim:phone,mobile putki,putke:pipeline puuttu:missing
päivit:update,refresh päivä,päivi:day,daily,date päivämäär:date pääsy:access päätö:decision raja,rajoi:limit,quota,cap rajapin:interface,api
rakent,rakennu:build raport:report reititi:router,gateway reitti,reiti:route,routing,router rekisteri:registry riippuvu:dependency
rinnak:parallel,sharding,concurrent rivi,rive:row,line ryhmä:group,team saavutettav:accessibility salais:secret sarak:column selain,selaim:browser
selvit:diagnose,investigate seura:monitor,watch,track,follow signaali:signal siirto,siirt,siirr:transfer,move,migration siivo:clean,cleanup,prune
sijain,sijait:location,locate silta,silla:bridge sisältö,sisällö:content sivu:page,site sivusto:site,page skann:scan sopimu:contract,agreement
sovellu:app suodat:filter suojau,suoja:protect,guard,security suosik:favorite suostumu:consent suunnit:design,plan synkr:sync syvyy:depth
syöte,syött:feed,input sähköposti:mail,smtp sää:weather sääntö,säännö:rule,policy tahdi,tahti:cadence tallen:save,store,record tapahtum:event
tarkist,tarkast:check,verify,validate,audit tarkkuu:precision,accuracy taulu:table,board tausta:background teema:theme tehdas,tehta:factory
tehtäv:task,work tekoäly:ai teksti:text terve:health testi,testa:test tiedosto:file tieto,tiedo:knowledge,data tietokan:database
tietokone:computer,machine tietoturva:security tila:state,status,space tilannekuva:snapshot,status tilau:order,subscription toden:verify,auth
todist:evidence,proof toimin:operation,action toimitu:delivery toistu:repeat,repeated,recurring tulos,tulok:result tulost:print tumma:dark
tunnist:identify,auth,recognition tunnu:token,credential tuotanto,tuotanno:production tuote,tuott:product tutkim:research tuuli,tuule:wind tyyli:style
työ:work,job,task työkalu:tool työläi:worker työnkul:workflow työtila:workspace täynnä:full täysi,täyd:full töiden,töitä:work,job,task ulkoi:external
uudelleen:retry,again uudelleenkäynnist:restart,retry uudelleenkäyt:reuse uutis:news vaalea:light vahti,vahdi,valvo:monitor,watch,guard
vaihto,vaihtu:change,switch valin,valit:select,selection,choose valokuv:photo,image,picture vanhem:parent vanhentu:stale,expired
varasto:inventory,storage varau:reservation,booking varjo:shadow varmente:certificate varmist,varmenn:verify,validate varmuuskop:backup
vastaanot:receive,intake vastau:answer,response vene:boat verkko,verko:network,web verkkosivu:site,page versio:version,release
verta:compare,comparison vienti,vienni:export vierit:scroll viesti:message viikko,viiko:week,weekly viite,viitt:reference
vika,vian,viat,viko:failure,fault,error virhe:error,failure visuaal:visual vuokrala:tenant väite,väitt:claim välimuist:cache väri,väre:color
väylä:lane,bus ydin,ytime:core yhdist:merge,combine,connect yhteenve:summary yhtey:connection,contact yhtälö:equation yksittäi:single,sole
yksity:private yksityisy:privacy ylläpit,ylläpid:maintenance ympäristö:environment yritys,yrityk:company ääni,ääne:voice,audio,speech`;

const FINNISH_ENDINGS = new Set((
  "n t a ä in en an än it ia iä ja jä ssa ssä sta stä lla llä lta ltä lle ksi na nä ta tä tta ttä hin seen iin aan ään issa issä ista " +
  "istä illa illä ilta iltä ille iksi ina inä ien iden jen eja ejä ita itä").split(" "));

const words = (s: string): string[] => s.toLowerCase().normalize("NFKC")
  .replace(/\bpull[ -]requests?\b/g, "pr").match(/[\p{L}\p{N}]{2,}/gu) ?? [];

/** A row's words, with the parts of names such as FoundationModels and CI01. */
function rowWords(s: string): string[] {
  const all = words(s);
  for (const name of s.match(/[A-Za-z]*[a-z][A-Z][A-Za-z]*/g) ?? []) all.push(...words(name.replace(/([a-z])([A-Z])/g, "$1 $2")));
  for (const numbered of s.toLowerCase().match(/\b[a-z]{2,}(?=\d+\b)/g) ?? []) all.push(numbered);
  return all;
}

/** One form for "renewal", "renewing" and "renew". It only has to treat both sides alike. */
function stem(word: string): string {
  if (/\d/.test(word) || word.length < 4) return word;
  let s = word;
  if (s.endsWith("ies")) s = s.slice(0, -3) + "y";
  else if (/(ss|sh|ch|x|z)es$/.test(s)) s = s.slice(0, -2);
  else if (/[^sui]s$/.test(s)) s = s.slice(0, -1);
  const cut = /^(.{4,}?)(ing|ed|er|ment|(?<=.{5})(?:al|or))$/.exec(s);
  if (cut) s = cut[1]!.replace(/([bdfgmnprt])\1$/, "$1");
  if (s.length > 4) s = s.replace(/e$/, "").replace(/y$/, "i");
  return s;
}

const alternatives = new Map<string, string[]>();
for (const group of SAME) {
  const stems = group.split(" ").map(stem);
  for (const s of stems) alternatives.set(s, stems);
}
const translate = (list: string): string[] => list.split(",").filter(Boolean).map(stem).flatMap(s => alternatives.get(s) ?? [s]);
const finnish = new Map(FINNISH.trim().split(/\s+/).flatMap(entry => {
  const [keys, meaning] = entry.split(":") as [string, string];
  return keys.split(",").map((key): [string, string[]] => [key, translate(meaning)]);
}));
const longestKey = Math.max(...[...finnish.keys()].map(k => k.length));

/** A row says the word when it has any of the stems, or all the parts of a joined word. */
type Term = { word: string; stems: Set<string>; joined?: string[] };

function occurrences(term: Term, counts: ReadonlyMap<string, number>): number {
  let n = 0;
  for (const s of term.stems) n += counts.get(s) ?? 0;
  return n || (term.joined ? Math.min(...term.joined.map(part => counts.get(part) ?? 0)) : 0);
}

/** The same word in the other language or in another form: "parametriset" and "parametric",
 * "reproducible" and "reproducibility". Spelling is evened out first, then a long
 * common beginning decides. */
const spelling = (s: string): string => s.replace(/ch|c/g, "k").replace(/x/g, "ks").replace(/th/g, "t").replace(/ph/g, "f").replace(/(.)\1/g, "$1");
function cognates(word: string, vocabulary: ReadonlySet<string>): string[] {
  const asked = spelling(word);
  return [...vocabulary].filter(v => {
    const known = spelling(v);
    let same = 0;
    while (same < known.length && known[same] === asked[same]) same++;
    return same >= 5 && same >= 0.8 * known.length && same >= 0.6 * asked.length;
  });
}

/** "lipsync" where the rows say "lip sync". Two separate words would let "barcode" match any "code". */
function joinedParts(word: string, vocabulary: ReadonlySet<string>): string[] | undefined {
  for (let n = 3; n <= word.length - 3; n++) {
    const parts = [stem(word.slice(0, n)), stem(word.slice(n))];
    if (parts.every(part => vocabulary.has(part))) return parts;
  }
}

/** Parts of a Finnish word or compound, or null when it has no known part. */
function finnishParts(word: string): Term[] | null {
  const parts: Term[] = []; // each carries the whole word, which is what the caller wrote
  let unknown = "", known = false;
  // Letters after a known part are its ending unless there are enough of them for a word.
  const close = () => {
    if (unknown.length >= (known ? 8 : 4)) parts.push({ word, stems: new Set([stem(unknown)]) });
    unknown = "";
  };
  for (let at = 0; at < word.length;) {
    let key = "";
    // Inside a word a short key is more often a coincidence than a part.
    for (let n = Math.min(longestKey, word.length - at); n >= (at ? 4 : 3) && !key; n--)
      if (finnish.has(word.slice(at, at + n))) key = word.slice(at, at + n);
    if (!key) { unknown += word[at++]; continue; }
    close();
    known = true;
    const stems = finnish.get(key)!;
    if (stems.length) parts.push({ word, stems: new Set(stems) });
    at += key.length;
  }
  if (!known) return null;
  close();
  return parts;
}

function questionTerms(question: string, vocabulary: ReadonlySet<string>): Term[] {
  const asked = words(question).filter(w => !STOP.has(w));
  const parts = asked.map(w => vocabulary.has(stem(w)) ? null : finnishParts(w));
  const inFinnish = parts.some(Boolean) || words(question).some(w => STOP.has(w) && /[äö]|^(onko|eli|joka|jotka|koko)$/.test(w));
  const terms = asked.flatMap((word, i): Term[] => {
    const s = stem(word), exact = alternatives.get(s) ?? [s];
    const translated = parts[i] ?? (inFinnish ? finnishParts(word) : null);
    // A loan word or a name with a Finnish ending: "conductorin", "pluginit".
    let base: string | undefined;
    if (!vocabulary.has(s)) for (let n = 1; n <= 4 && word.length - n >= 3 && !base; n++)
      if (FINNISH_ENDINGS.has(word.slice(-n)) && vocabulary.has(stem(word.slice(0, -n)))) base = stem(word.slice(0, -n));
    if (translated && !vocabulary.has(s)) return translated;
    if (translated?.length === 1) return [{ word, stems: new Set([...exact, ...translated[0]!.stems]) }];
    if (vocabulary.has(s) || base) return [{ word, stems: new Set(base ? [...exact, base] : exact) }];
    return [{ word, stems: new Set([...exact, ...cognates(word, vocabulary)]), joined: joinedParts(word, vocabulary) }];
  });
  const seen = new Set<string>();
  return terms.filter(t => { const key = [...t.stems].sort().join(" "); return !seen.has(key) && !!seen.add(key); });
}

/** Rank the rows in scope for a question, best first. Rarity is counted over all
 * rows, so asking about one repository does not change what a word is worth. */
export function portfolioAnswers(question: string, rows: readonly AnswerRow[], inScope: (row: number) => boolean = () => true): RankedRow[] {
  const documents = rows.map(r => {
    const counts = new Map<string, number>(), named = r.names.flatMap(rowWords).map(stem);
    const all = [...named, ...rowWords(r.text).map(stem)];
    for (const s of all) counts.set(s, (counts.get(s) ?? 0) + 1);
    return { counts, names: new Set(named), length: all.length };
  });
  const vocabulary = new Set(documents.flatMap(d => [...d.counts.keys()]));
  const terms = questionTerms(question, vocabulary);
  if (!terms.length) return [];
  const average = documents.reduce((sum, d) => sum + d.length, 0) / documents.length;
  const weights = terms.map(t => {
    const having = documents.filter(d => occurrences(t, d.counts)).length;
    return Math.log(1 + (rows.length - having + 0.5) / (having + 0.5));
  });
  const total = weights.reduce((a, b) => a + b, 0);
  const literal = question.trim().toLowerCase().normalize("NFKC");
  const found: Array<RankedRow & { bm25: number; named: number; exact: boolean; coverage: number }> = [];
  documents.forEach((d, row) => {
    if (!inScope(row)) return;
    let coverage = 0, named = 0, bm25 = 0;
    const missing: string[] = [];
    terms.forEach((t, i) => {
      const count = occurrences(t, d.counts);
      if (!count) { missing.push(t.word); return; }
      coverage += weights[i]! / total;
      if ([...t.stems].some(s => d.names.has(s))) named += weights[i]! / total;
      bm25 += weights[i]! * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * d.length / average));
    });
    if (coverage) found.push({ row, score: 0, missing: [...new Set(missing)], covered: false, coverage, named, bm25,
      exact: rows[row]!.names.some(n => n.toLowerCase() === literal) });
  });
  const best = Math.max(...found.map(f => f.bm25));
  for (const f of found) {
    f.covered = f.exact || f.coverage >= COVERED || f.coverage >= COVERED_LONG && f.coverage * total >= INFORMATION;
    f.score = f.exact ? 1 : Math.round((0.8 * f.coverage + 0.12 * f.named + 0.08 * f.bm25 / best) * 1000) / 1000;
  }
  return found.sort((a, b) => Number(b.exact) - Number(a.exact) || Number(b.covered) - Number(a.covered) || b.score - a.score || a.row - b.row)
    .map(({ row, score, missing, covered }) => ({ row, score, missing, covered }));
}
