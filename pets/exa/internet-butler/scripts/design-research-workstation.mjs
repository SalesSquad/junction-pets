import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {productDesignReport,renderDesignResearchHtml} from './design-research-report.mjs';
import {findOwnerReferences} from './design-reference-projection.mjs';
import {researchBibliography,DESIGN_TOPICS} from './design-scholarly-bibliography.mjs';
const projection=new URL('../docs/design-reference-projection-20261208.json',import.meta.url);
const dossier=new URL('../docs/PRODUCT-DESIGN-RESEARCH-EVIDENCE-20261208.md',import.meta.url);
export async function designWorkstation(topic,fetcher=fetch){
 if(!Object.hasOwn(DESIGN_TOPICS,topic))throw Error('Choose a fixed design research topic');
 const report=productDesignReport(readFileSync(dossier,'utf8'),topic==='motion'?'motion':'design');
 const bibliography=await researchBibliography(topic,fetcher);
 report.limitations[0]='Original owner observations are a dated snapshot; current scholarly results are bibliographic metadata only';
 const query=topic==='motion'?'motion':topic==='design-tokens'?'layout typography design':'accessibility';
 const ownerReferenceNavigation=findOwnerReferences(JSON.parse(readFileSync(projection,'utf8')),query);
 return {schema:'butler.design-workstation/v1',topic,report,bibliography,ownerReferenceNavigation};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [topic,format='html']=process.argv.slice(2);
 if(process.argv.length>4||!['html','json'].includes(format))throw Error('Usage: design-research-workstation.mjs topic [html|json]');
 const result=await designWorkstation(topic);
 process.stdout.write(format==='html'?renderDesignResearchHtml(result.report,result.bibliography,result.ownerReferenceNavigation):JSON.stringify(result,null,2)+'\n');
 if(result.bibliography.sources.every(s=>s.status==='unavailable'))process.exitCode=2;
}
