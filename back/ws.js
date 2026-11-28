const ws = require("ws");
var server = new ws.Server({port:1138});

server.on("connection", (ws)=>{ //ws = client
  ws.on("message",(message)=>{
    console.log("Received: "+message);
    server.clients.forEach((client) => {
      client.send(message+' : '+new Date());
    });
  });

  ws.on("close", ()=>{
    console.log("I lost a client");
  });
});
console.log("started");
