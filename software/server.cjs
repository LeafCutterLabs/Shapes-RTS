const http=require('node:http'),fs=require('node:fs'),{randomUUID}=require('node:crypto')
const rooms=new Map(),page=fs.readFileSync(__dirname+'/index.html')
const near=(a,b)=>Math.abs(a%9-b%9)+Math.abs(Math.floor(a/9)-Math.floor(b/9))===1
function create(layout){
 let board=Array(45).fill(null)
 for(let i of (layout?[3,5,13,21,23,31,39,41]:[4,11,15,22,29,33,40]))board[i]={ore:i===22?4200:2100}
 return {board,players:[],left:2100,layout}
}
function power(r,i,p){
 return r.board.reduce((n,b,j)=>n+(near(i,j)&&b?.p===p?(b.kind==='Fort'?3:1):0),0)
}
function access(r,i,p){
 let a=power(r,i,p)
 return a>0&&a>=power(r,i,1-p)
}
function play(r,p,a,i){
 let u=r.players[p],b=r.board[i]
 if(!r.running||!Number.isInteger(i)||i<0||i>=45)return
 if(a==='Camp'&&!b&&access(r,i,p)&&u.wood>=40){
 u.wood-=40;r.board[i]={kind:a,p}
 }else if(a==='Fort'&&b?.p===p&&b.kind==='Camp'&&u.wood>=100){
 u.wood-=100;b.kind=a
 }else if(a==='Mine'&&b?.ore&&access(r,i,p)&&u.jobs.length<u.workers)u.jobs.push(i)
 else if(a==='Recall')u.jobs=u.jobs.filter(j=>j!==i)
 else if(a==='Hire'&&u.workers<14&&u.wood>=80){u.wood-=80;u.workers++}
}
function tick(r){
 if(!r.running)return
 for(let p=0;p<2;p++){
 let u=r.players[p]
 u.jobs=u.jobs.filter(i=>r.board[i].ore&&access(r,i,p))
 u.wood+=(u.workers-u.jobs.length)*(u.civ===0?1.15:1)/5
 }
 // Alternate priority for the last ore.
 for(let p of [r.left%2,1-r.left%2]){
 let u=r.players[p]
 for(let i of u.jobs){
 let b=r.board[i],amount=Math.min(b.ore,u.civ===1?0.46:0.4)
 b.ore-=amount;u.gold+=amount
 }}
 if(!--r.left){
 r.running=false
 let scores=r.players.map((u,p)=>Math.round(u.gold)+r.board.filter(b=>b?.p===p&&b.kind==='Fort').length*100)
 r.result=scores[0]===scores[1]?'Draw':(scores[0]>scores[1]?'Blue':'Red')+' wins'
 }
}
function request(d){
 let {room,key,a,i,civ,layout}=d
 if(!/^[A-Z0-9]{4,12}$/.test(room))throw Error('Use 4–12 letters or digits')
 let r=rooms.get(room)
 if(!r&&a==='Join'){r=create(layout===1);rooms.set(room,r)}
 if(!r)throw Error('Room expired. Reload to join.')
 let p=r.players.findIndex(u=>u.key===key)
 if(p<0){
 if(a!=='Join'||r.players.length===2)throw Error('Choose another room code')
 p=r.players.length
 key=randomUUID()
 r.players.push({key,civ:[0,1,2].includes(civ)?civ:0,wood:civ===2?245:180,gold:0,workers:6,jobs:[]})
 r.board[p?26:18]={p,kind:'City'}
 if(p)r.running=true
 }else play(r,p,a,i)
 r.seen=Date.now()
 return {...r,p,key,players:r.players.map(({key,...u})=>u)}
}
if(require.main===module){
 setInterval(()=>{for(let [code,r] of rooms)if(Date.now()-r.seen>3600000)rooms.delete(code);else tick(r)},1000)
 http.createServer(async(req,res)=>{
 if(req.method==='GET'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(page)}
 try{
 if(req.headers['content-type']!=='application/json')throw Error('JSON required')
 let data=''
 for await(let chunk of req){data+=chunk;if(data.length>1024)throw Error('Too large')}
 res.end(JSON.stringify(request(JSON.parse(data))))
 }catch(e){res.end(JSON.stringify({error:e.message}))}
 }).listen(8787,'0.0.0.0')
}
module.exports={tick,request,rooms}

