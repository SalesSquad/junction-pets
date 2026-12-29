import test from 'node:test';
import assert from 'node:assert/strict';
import {parseIfc} from '../src/ifc.mjs';
import {answerIfc} from '../src/ifc-qa.mjs';
const types=['IFCTANK','IFCPUMP','IFCVALVE','IFCPIPESEGMENT','IFCPIPEFITTING','IFCCABLECARRIERSEGMENT','IFCELECTRICDISTRIBUTIONBOARD','IFCBUILDINGELEMENTPROXY','IFCFILTER','IFCFAN','IFCHEATEXCHANGER','IFCFIRESUPPRESSIONTERMINAL','IFCFURNITURE','IFCJUNCTIONBOX'];
const records=types.map((t,i)=>`#${i+2}=${t}('${String(i+2).padStart(22,'0')}',$,'Object',$,$,$,$,$,.NOTDEFINED.);`);
const fixture=`ISO-10303-21;HEADER;FILE_SCHEMA(('IFC4'));ENDSEC;DATA;#1=IFCWALL('0000000000000000000001',$,'Wall',$,$,$,$,$,.NOTDEFINED.);${records.join('')}ENDSEC;END-ISO-10303-21;`;
test('industrial source record retention opt-in, existing wall quantity unchanged',()=>{
 const baseline=parseIfc(fixture), candidate=parseIfc(fixture,{retainIndustrialProducts:true});
 assert.equal(baseline.entities.size,1);assert.equal(candidate.entities.size,types.length+1);
 for(let i=0;i<types.length;i++){const e=candidate.entities.get(i+2);assert.equal(e.type,types[i]);assert.equal(e.sourceRecord,records[i]);}
 assert.deepEqual(answerIfc(candidate,'How many walls are there in the model?'),answerIfc(baseline,'How many walls are there in the model?'));
 assert.equal(answerIfc(candidate,'How many pumps are there in the model?').status,'abstained');
});
test('duplicate, malformed and invalid option remain rejected',()=>{
 assert.throws(()=>parseIfc(fixture,{retainIndustrialProducts:'true'}),/option/);
 assert.throws(()=>parseIfc(fixture.replace('#3=IFCPUMP','#2=IFCPUMP'),{retainIndustrialProducts:true}),/Duplicate/);
 assert.throws(()=>parseIfc(fixture.replace("'Object'", "#oops"),{retainIndustrialProducts:true}),/reference/);
});
