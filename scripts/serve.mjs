import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
export function startServer(port = 4173) {
  const root = resolve('tests/fixtures');
  return new Promise(done=>{
    const server=createServer(async(req,res)=>{
      const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname === '/' ? '/forms.html' : new URL(req.url,'http://localhost').pathname));
      if (!path.startsWith(root+'\\') && !path.startsWith(root+'/')) {res.writeHead(403).end();return;}
      try{const data=await readFile(path);res.setHeader('Content-Type',extname(path)==='.js'?'text/javascript':'text/html; charset=utf-8');res.end(data)}catch{res.writeHead(404).end('Not found')}
    }).listen(port,'127.0.0.1',()=>done(server));
  });
}
if (process.argv[1] && resolve(process.argv[1])===resolve('scripts/serve.mjs')) { await startServer();console.log('Test forms: http://127.0.0.1:4173/forms.html · Ctrl+C to stop'); }
