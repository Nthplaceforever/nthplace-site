importScripts('acorn.js','analyze.js');
onmessage=e=>{try{postMessage(analyze(e.data))}catch{postMessage({error:'This snippet is too deeply nested. Try a smaller section.'})}};
