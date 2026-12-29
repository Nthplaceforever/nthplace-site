// Run node stock.cjs with the detector's acorn.js and analyze.js in ../ai-slop-detector/.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context=vm.createContext({});
for(const file of ['acorn.js','analyze.js']){
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../ai-slop-detector',file),'utf8'),context);
}
function ship(o){if(o){if(o.items){if(o.paid){if(o.address){if(o.stock>0){return true}}}}}return false}
function pickup(o){if(o){if(o.items){if(o.paid){if(o.address){if(o.stock>0){return true}}}}}return false}
function eligible(o){return Boolean(o && o.items && o.paid && o.address && o.stock>0)}
function broken(o){return Boolean(o && o.items && o.paid && o.address && o.stock>=0)}
console.log('variant,score,checks,failures');
for(const [name,rule] of [['original',null],['shared',eligible],['boundary_bug',broken]]){
 const code=rule ? [rule,'function ship(o){return '+rule.name+'(o)}','function pickup(o){return '+rule.name+'(o)}'].join('\n') : [ship,pickup].join('\n');
 const result=context.analyze(code);
 if(result.error)throw Error(result.error);
 // These fixtures are fixed here. No input files or user snippets are evaluated.
 const handlers=vm.runInNewContext(code+'\n;[ship,pickup]');
 let checks=0,failures=0;
 for(const items of [false,true])for(const paid of [false,true])for(const address of [false,true]){
  for(const stock of [-1,0,1])for(const handler of handlers){
   checks++;
   if(handler({items,paid,address,stock})!==(items && paid && address && stock===1))failures++;
  }
 }
 console.log([name,result.score,checks,failures].join(','));
}
