require('http').createServer((req,res)=>{
let body=''
req.on('data',d=>body+=d)
req.on('end',()=>{
 res.setHeader('Content-Type','application/json')
 if(req.method==='POST'&&JSON.parse(body).start_url==='https://pelisjuanita.com/movies/test')res.end(JSON.stringify({session_id:'id35',embed_url:'https://test.hyperbeam.com/session',admin_token:'mock-secret'}))
 else if(req.method==='DELETE')res.end('{}')
 else {res.statusCode=400;res.end('{}')}
})
}).listen(3235,'127.0.0.1')
