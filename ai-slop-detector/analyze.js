// Review index v1. Only parse the supplied text. Never import or execute it.
function analyze(source) {
 if(typeof source!=='string'||source.length>150000)return {error:'Choose a smaller section, up to 150,000 characters.'};
 const tokens=[];
 let ast;
 for(const sourceType of ['module','script']){
  tokens.length=0;
  try {
   ast=acorn.parse(source,{ecmaVersion:2025,locations:true,sourceType,onToken:tokens});
   break;
  }catch(err){
   if(sourceType==='script')return {error:'Could not parse JavaScript'+(err.loc?' near line '+err.loc.line:'')+'. Check the syntax. JSX and TypeScript are unsupported.'}
  }
 }
 const funcs=[],bodies=new Map();
 const functionTypes=new Set(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression']);
 const branches=new Set(['IfStatement','ConditionalExpression','ForStatement','ForInStatement','ForOfStatement','WhileStatement','DoWhileStatement','CatchClause','AssignmentPattern','LogicalExpression']);
 const controls=new Set(['IfStatement','ForStatement','ForInStatement','ForOfStatement','WhileStatement','DoWhileStatement','TryStatement','SwitchStatement']);
 function lower(start){
  let l=0,r=tokens.length;
  while(l<r){const m=(l+r)>>1;if(tokens[m].start<start)l=m+1;else r=m}
  return l
 }
 function walk(node,scope,depth,parent){
  if(!node||typeof node.type!=='string')return;
  const fn=functionTypes.has(node.type);
  if(fn){
   const line=node.loc.start.line;
   const label=node.id?.name||parent?.id?.name||parent?.key?.name||'anonymous';
   scope={label:label.slice(0,60),line,complexity:1,depth:0,lines:0,duplicates:0};
   funcs.push(scope);depth=0;
   const from=lower(node.start),end=lower(node.end);
   const occupied=new Set();
   for(let i=from;i<end;i++){
    const t=tokens[i];
    for(let j=t.loc.start.line;j<=t.loc.end.line;j++)occupied.add(j);
   }
   scope.lines=occupied.size;
   const b=lower(node.body.start);
   if(end-b>=30){
    const key=JSON.stringify(tokens.slice(b,end).map(t=>source.slice(t.start,t.end)));
    if(!bodies.has(key))bodies.set(key,[]);
    bodies.get(key).push(scope);
   }
  }
  if(scope){
   if(branches.has(node.type)||node.type==='SwitchCase'&&node.test||node.optional===true||node.type==='AssignmentExpression'&&['&&=','||=','??='].includes(node.operator))scope.complexity++;
   if(controls.has(node.type)&&!(node.type==='IfStatement'&&parent?.alternate===node))depth++;
   scope.depth=Math.max(depth,scope.depth);
  }
  for(const [k,value] of Object.entries(node)){
   if(['loc','start','end','type'].includes(k))continue;
   if(Array.isArray(value))for(const child of value)walk(child,scope,depth,node);
   else if(value&&typeof value==='object')walk(value,scope,depth,node);
  }
 }
 walk(ast,null,0,null);
 if(!funcs.length)return {error:'No functions found. Paste a JavaScript function, arrow function or class method to review.'};
 for(const group of bodies.values())if(group.length>1){
  for(const f of group){f.duplicates=group.length-1;f.matches=group.slice(0,4).filter(x=>x!==f).slice(0,3).map(x=>x.line)}
 }
 const metrics=[['complexity','Decision paths',20,'Separate independent decisions and test their boundary cases.'],
 ['depth','Control nesting',4,'Try a guard clause to remove one nested block.'],
 ['lines','Code lines',50,'Look for a single responsibility you can extract and name.'],
 ['duplicates','Repeated bodies',0,'Compare the matched functions before sharing an implementation.']];
 const rules=metrics.map(([key,title,limit,tip])=>{
  const worst=funcs.reduce((a,b)=>b[key]>a[key]?b:a);
  const value=worst[key];
  const loss=Math.min(25,limit?Math.ceil(25*Math.max(0,value-limit)/limit):10*value);
  return {key,title,limit,value,loss,tip,worst,count:funcs.filter(f=>f[key]>limit).length}
 });
 return {score:100-rules.reduce((a,r)=>a+r.loss,0),rules,total:funcs.length,flagged:funcs.filter(f=>metrics.some(([k,,t])=>f[k]>t)).length};
}
